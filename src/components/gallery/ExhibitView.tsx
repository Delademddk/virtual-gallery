"use client";

import dynamic from "next/dynamic";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  Scan,
  X,
} from "lucide-react";
import {
  findExhibit,
  loadExhibitText,
  type Exhibit,
  type ExhibitText,
} from "@/src/data/exhibits";
import { cloneExhibit } from "@/src/components/three/exhibitRegistry";
import AudioGuide, { AudioComingSoon } from "./AudioGuide";
import type { ViewerApi } from "./ArtifactViewer";

// The 3D viewer loads only when an artifact is opened.
const ArtifactViewer = dynamic(() => import("./ArtifactViewer"), {
  ssr: false,
  loading: () => <p className="exhibit-visual__message">Preparing 3D view…</p>,
});

/* ---------- Painting: uncropped, with an enlarged zoom view ---------- */

function PaintingZoom({
  exhibit,
  onClose,
}: {
  exhibit: Exhibit;
  onClose: () => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null);
  const zoomTo = (scale: number) =>
    setView((v) => {
      const next = Math.min(4, Math.max(1, scale));
      return next === 1 ? { scale: 1, x: 0, y: 0 } : { ...v, scale: next };
    });

  useEffect(() => {
    closeButton.current?.focus();
    const node = stage.current;
    if (!node) return;
    // Wheel zoom must not scroll the page behind, so it is not passive.
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      setView((v) => {
        const next = Math.min(4, Math.max(1, v.scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
        return next === 1 ? { scale: 1, x: 0, y: 0 } : { ...v, scale: next };
      });
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, []);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const last = pointers.current.get(e.pointerId);
    if (!last) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const gap = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current) {
        const ratio = gap / pinch.current;
        setView((v) => {
          const next = Math.min(4, Math.max(1, v.scale * ratio));
          return next === 1 ? { scale: 1, x: 0, y: 0 } : { ...v, scale: next };
        });
      }
      pinch.current = gap;
    } else if (pointers.current.size === 1) {
      setView((v) =>
        v.scale === 1
          ? v
          : { ...v, x: v.x + e.clientX - last.x, y: v.y + e.clientY - last.y },
      );
    }
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };

  return (
    <div className="exhibit-zoom" role="group" aria-label={`Enlarged view: ${exhibit.title}`}>
      <div
        ref={stage}
        className="exhibit-zoom__stage"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <img
          src={exhibit.image}
          alt={exhibit.imageAlt ?? exhibit.title}
          draggable={false}
          style={{
            transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})`,
          }}
        />
      </div>
      <div className="exhibit-zoom__controls">
        <button type="button" aria-label="Zoom out" onClick={() => zoomTo(view.scale / 1.4)} disabled={view.scale <= 1}>
          <Minus size={18} />
        </button>
        <span aria-live="polite">{Math.round(view.scale * 100)}%</span>
        <button type="button" aria-label="Zoom in" onClick={() => zoomTo(view.scale * 1.4)} disabled={view.scale >= 4}>
          <Plus size={18} />
        </button>
        <button type="button" aria-label="Fit to screen" onClick={() => zoomTo(1)}>
          <Scan size={18} />
        </button>
        <button ref={closeButton} type="button" className="exhibit-zoom__close" onClick={onClose}>
          <Minimize2 size={18} /> Close enlarged view
        </button>
      </div>
    </div>
  );
}

/* ---------- Visual panel ---------- */

function ArtifactVisual({ exhibit }: { exhibit: Exhibit }) {
  const object = useMemo(() => cloneExhibit(exhibit.id), [exhibit.id]);
  const api = useRef<ViewerApi | null>(null);
  const [failed, setFailed] = useState(false);
  const has3D = !!object && !failed;
  const [mode, setMode] = useState<"model" | "photo">(has3D ? "model" : "photo");
  const showModel = has3D && mode === "model";

  return (
    <>
      {has3D && exhibit.image && (
        <div className="exhibit-mode" role="group" aria-label="View mode">
          <button type="button" aria-pressed={mode === "model"} onClick={() => setMode("model")}>
            3D model
          </button>
          <button type="button" aria-pressed={mode === "photo"} onClick={() => setMode("photo")}>
            Photo
          </button>
        </div>
      )}
      {showModel && object ? (
        <>
          <div className="exhibit-viewer">
            <ArtifactViewer
              object={object}
              api={api}
              onError={() => setFailed(true)}
              label={`${exhibit.title}, 3D model. Drag to rotate; use the buttons to zoom or reset.`}
            />
          </div>
          <div className="exhibit-viewer__controls">
            <button type="button" aria-label="Zoom in" onClick={() => api.current?.zoom(0.8)}>
              <Plus size={18} />
            </button>
            <button type="button" aria-label="Zoom out" onClick={() => api.current?.zoom(1.25)}>
              <Minus size={18} />
            </button>
            <button type="button" aria-label="Rotate left" onClick={() => api.current?.rotate(-Math.PI / 6)}>
              <RotateCcw size={18} />
            </button>
            <button type="button" aria-label="Rotate right" onClick={() => api.current?.rotate(Math.PI / 6)}>
              <RotateCw size={18} />
            </button>
            <button type="button" className="exhibit-viewer__reset" onClick={() => api.current?.reset()}>
              Reset view
            </button>
          </div>
          <p className="exhibit-visual__hint" aria-hidden="true">
            Drag to rotate · scroll or pinch to zoom
          </p>
        </>
      ) : exhibit.image ? (
        <div className="exhibit-visual__frame">
          <img src={exhibit.image} alt={exhibit.imageAlt ?? exhibit.title} />
        </div>
      ) : (
        <p className="exhibit-visual__message">
          {failed ? "The 3D view couldn’t load, and no photograph is available yet." : "No image of this object is available yet."}
        </p>
      )}
    </>
  );
}

function PaintingVisual({
  exhibit,
  onEnlarge,
}: {
  exhibit: Exhibit;
  onEnlarge: () => void;
}) {
  return (
    <>
      <div className="exhibit-visual__frame">
        <img src={exhibit.image} alt={exhibit.imageAlt ?? exhibit.title} />
      </div>
      <button type="button" className="exhibit-enlarge" onClick={onEnlarge}>
        <Maximize2 size={16} />
        <span>Enlarge and zoom</span>
      </button>
    </>
  );
}

/* ---------- Information panel ---------- */

type TabId = "overview" | "history" | "details";

function ExhibitInfo({
  exhibit,
  music,
}: {
  exhibit: Exhibit;
  music: RefObject<HTMLAudioElement | null>;
}) {
  const [text, setText] = useState<{ data?: ExhibitText; error?: boolean }>({});
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState<TabId>("overview");
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});

  useEffect(() => {
    if (!exhibit.historyFile) return;
    let live = true;
    loadExhibitText(exhibit.historyFile).then(
      (data) => live && setText({ data }),
      () => live && setText({ error: true }),
    );
    return () => {
      live = false;
    };
  }, [exhibit.historyFile, attempt]);

  const paragraphs = text.data?.paragraphs ?? [];
  const intro = paragraphs[0];
  const overview = paragraphs[1];
  const history = paragraphs.slice(2);
  const loading = !!exhibit.historyFile && !text.data && !text.error;

  const tabs: { id: TabId; label: string }[] = [
    { id: "overview", label: "Overview" },
    ...(history.length ? [{ id: "history" as const, label: "History" }] : []),
    { id: "details", label: "Details" },
  ];
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const target =
      step !== 0
        ? tabs[(index + step + tabs.length) % tabs.length]
        : e.key === "Home"
          ? tabs[0]
          : e.key === "End"
            ? tabs[tabs.length - 1]
            : null;
    if (!target) return;
    e.preventDefault();
    setTab(target.id);
    tabRefs.current[target.id]?.focus();
  };

  const facts = [
    exhibit.origin && { label: "Cultural origin", value: exhibit.origin },
    exhibit.period && { label: "Date or period", value: exhibit.period },
  ].filter(Boolean) as { label: string; value: string }[];

  return (
    <div className="exhibit-content">
      <span className="exhibit-eyebrow">
        {exhibit.kind === "painting" ? "PAINTING · TEAM IMAGE COLLECTION" : "ARTIFACT"}
      </span>
      <h2 id="exhibit-title" className="exhibit-title">
        {exhibit.title}
      </h2>

      {exhibit.kind === "painting" &&
        (loading ? (
          <p className="exhibit-intro exhibit-intro--loading">Loading the exhibit text…</p>
        ) : text.error ? (
          <p className="exhibit-intro" role="alert">
            The exhibit text couldn’t load.{" "}
            <button type="button" className="exhibit-retry" onClick={() => {
              setText({});
              setAttempt((n) => n + 1);
            }}>
              Try again
            </button>
          </p>
        ) : (
          intro && <p className="exhibit-intro">{intro}</p>
        ))}

      {facts.length > 0 && (
        <dl className="exhibit-facts">
          {facts.map((fact) => (
            <div key={fact.label}>
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="exhibit-tabs" role="tablist" aria-label="About this exhibit">
        {tabs.map((item, index) => (
          <button
            key={item.id}
            ref={(node) => {
              tabRefs.current[item.id] = node;
            }}
            type="button"
            role="tab"
            id={`exhibit-tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls={`exhibit-panel-${item.id}`}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => setTab(item.id)}
            onKeyDown={(e) => onTabKey(e, index)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div
        className="exhibit-panel"
        role="tabpanel"
        id={`exhibit-panel-${tab}`}
        aria-labelledby={`exhibit-tab-${tab}`}
        tabIndex={0}
      >
        {tab === "overview" &&
          (exhibit.kind === "painting" ? (
            overview ? <p>{overview}</p> : loading ? null : <p>No overview has been written yet.</p>
          ) : (
            <div className="exhibit-research">
              <strong>Research in progress</strong>
              <p>
                Verified history, cultural origin and date for this object have not been added yet.
                Until they are, AZANIA shows only what is known: its name and the team’s 3D model.
              </p>
            </div>
          ))}
        {tab === "history" && history.map((line) => <p key={line}>{line}</p>)}
        {tab === "details" && (
          <dl className="exhibit-details">
            <div>
              <dt>Type</dt>
              <dd>{exhibit.kind === "painting" ? "Painting or image" : "Object"}</dd>
            </div>
            {exhibit.kind === "painting" ? (
              <div>
                <dt>Image date and artist</dt>
                <dd className="is-pending">Not yet recorded</dd>
              </div>
            ) : (
              <div>
                <dt>3D model</dt>
                <dd>Part of the AZANIA gallery model</dd>
              </div>
            )}
            <div>
              <dt>Text</dt>
              <dd className="is-pending">
                {exhibit.historyFile ? "Team research; sources not yet listed" : "Not yet written"}
              </dd>
            </div>
          </dl>
        )}
      </div>

      {exhibit.audio ? <AudioGuide audio={exhibit.audio} music={music} /> : <AudioComingSoon />}

      <details className="exhibit-credits">
        <summary>Credits and sources</summary>
        <dl>
          {exhibit.credits.map((credit) => (
            <div key={credit.label}>
              <dt>{credit.label}</dt>
              <dd className={credit.pending ? "is-pending" : undefined}>{credit.value}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}

/* ---------- The view ---------- */

export default function ExhibitView({
  ids,
  currentId,
  onChange,
  onClose,
  music,
}: {
  /** Exhibits available in the loaded room, in catalogue order. */
  ids: string[];
  currentId: string;
  onChange: (id: string) => void;
  onClose: () => void;
  music: RefObject<HTMLAudioElement | null>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [zoomed, setZoomed] = useState(false);
  // After the opening animation, switching exhibits uses a quieter crossfade.
  const [settled, setSettled] = useState(false);
  const exhibit = findExhibit(currentId);
  const index = ids.indexOf(currentId);
  const previous = index > 0 ? findExhibit(ids[index - 1]) : undefined;
  const next = index >= 0 && index < ids.length - 1 ? findExhibit(ids[index + 1]) : undefined;
  const sameKind = ids.filter((id) => findExhibit(id)?.kind === exhibit?.kind);

  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    const timer = window.setTimeout(() => setSettled(true), 600);
    return () => {
      window.clearTimeout(timer);
      node?.close();
    };
  }, []);

  if (!exhibit) return null;
  const go = (target?: Exhibit) => {
    if (!target) return;
    setZoomed(false);
    onChange(target.id);
  };

  return (
    <dialog
      ref={dialog}
      className="exhibit-view"
      aria-labelledby="exhibit-title"
      onCancel={(e) => {
        e.preventDefault();
        if (zoomed) setZoomed(false);
        else onClose();
      }}
    >
      <div className="exhibit-shell" data-settled={settled || undefined}>
        <div className="exhibit-topbar">
          <button type="button" className="exhibit-back" onClick={onClose}>
            <ArrowLeft size={18} /> Back to gallery
          </button>
          <span className="exhibit-count">
            {exhibit.kind === "painting" ? "PAINTING" : "ARTIFACT"} ·{" "}
            {sameKind.indexOf(exhibit.id) + 1} OF {sameKind.length}
          </span>
          <button type="button" className="exhibit-close" aria-label="Close exhibit view" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="exhibit-body">
          <div className="exhibit-visual" key={`visual-${exhibit.id}`}>
            {exhibit.kind === "painting" ? (
              <PaintingVisual exhibit={exhibit} onEnlarge={() => setZoomed(true)} />
            ) : (
              <ArtifactVisual exhibit={exhibit} />
            )}
          </div>
          <div className="exhibit-info">
            <ExhibitInfo key={exhibit.id} exhibit={exhibit} music={music} />
          </div>
        </div>

        <nav className="exhibit-nav" aria-label="Other exhibits">
          {previous ? (
            <button type="button" onClick={() => go(previous)}>
              <ChevronLeft size={18} />
              <span>
                <span className="exhibit-nav__label">Previous ·</span> {previous.title}
              </span>
            </button>
          ) : (
            <span />
          )}
          {next ? (
            <button type="button" onClick={() => go(next)}>
              <span>
                <span className="exhibit-nav__label">Next ·</span> {next.title}
              </span>
              <ChevronRight size={18} />
            </button>
          ) : (
            <span />
          )}
        </nav>
        <p className="sr-only" aria-live="polite">
          {`Showing ${exhibit.title}`}
        </p>
        {zoomed && exhibit.image && <PaintingZoom exhibit={exhibit} onClose={() => setZoomed(false)} />}
      </div>
    </dialog>
  );
}
