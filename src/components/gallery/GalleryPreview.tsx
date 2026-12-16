"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  HelpCircle,
  X,
  Map as MapIcon,
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  Images,
} from "lucide-react";
import { useProgress } from "@react-three/drei";
import GalleryMap from "./GalleryMap";
import type { TourStop, TravelRequest } from "../three/controls/tourStops";
import TouchMovement from "./TouchMovement";
import type { NavigationInput } from "../three/controls/FirstPerson";
import { findExhibit } from "@/src/data/exhibits";
import ExhibitView from "./ExhibitView";
import { forgetNarrationMusic } from "./AudioGuide";
import { LOCAL_ASSETS } from "@/lib/assets";
import {
  reportGalleryAssetParseFailure,
  retryGalleryAsset,
} from "@/lib/galleryAsset";
import type { GalleryAssetSnapshot } from "@/lib/galleryAssetManager";
import { useGalleryAsset } from "@/src/hooks/useGalleryAsset";
const Scene = dynamic(() => import("@/src/components/three/GalleryScene"), {
  ssr: false,
});

const TOUCH_CONTROLS_QUERY = "(hover: none) and (pointer: coarse)";
const FINE_POINTER_QUERY = "(pointer: fine)";

function GallerySidePanel({
  closeLabel,
  onClose,
  children,
  footer,
}: {
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <aside className="gallery-panel">
      <button
        className="dialog-close"
        aria-label={closeLabel}
        onClick={onClose}
      >
        <X size={22} />
      </button>
      <div className="gallery-panel__body">{children}</div>
      <div className="gallery-panel__footer">{footer}</div>
    </aside>
  );
}

function formatBytes(bytes: number) {
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** Byte progress comes from the one application-wide streamed request. */
function LoadingProgress({ asset }: { asset: GalleryAssetSnapshot }) {
  const loaded = useProgress((state) => state.loaded);
  const total = useProgress((state) => state.total);
  const downloading = asset.phase === "downloading";
  const fraction = asset.totalBytes
    ? Math.min(1, asset.loadedBytes / asset.totalBytes)
    : asset.phase === "ready" || asset.phase === "preparing"
      ? 1
      : 0;
  const progress = Math.round(fraction * 100);
  const label =
    asset.phase === "checking-cache"
      ? "Checking for a saved gallery…"
      : downloading
        ? asset.totalBytes
          ? `Downloading ${formatBytes(asset.loadedBytes)} of ${formatBytes(asset.totalBytes)}.`
          : `Downloading ${formatBytes(asset.loadedBytes)}.`
        : asset.source === "persistent-cache"
          ? "Preparing the room…"
          : "Model ready. Preparing the room…";
  return (
    <>
      <span
        className="gallery-progress"
        role="progressbar"
        aria-label="Gallery loading progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={asset.totalBytes ? progress : undefined}
        style={{ "--progress": fraction } as CSSProperties}
      >
        <span />
      </span>
      <span>
        {label}{" "}
        <span className="gallery-progress-label" aria-hidden="true">
          {asset.phase === "ready" && total
            ? `${loaded} / ${total} files`
            : asset.totalBytes
              ? `${progress}%`
              : ""}
        </span>
      </span>
    </>
  );
}

function supportsPointerLook() {
  const canvas = document.querySelector<HTMLCanvasElement>(
    ".gallery-canvas canvas",
  );
  return Boolean(
    canvas?.requestPointerLock &&
      matchMedia(FINE_POINTER_QUERY).matches &&
      !matchMedia(TOUCH_CONTROLS_QUERY).matches,
  );
}

function requestPointerLook(onFailure: () => void) {
  const canvas = document.querySelector<HTMLCanvasElement>(
    ".gallery-canvas canvas",
  );
  if (!supportsPointerLook() || !canvas?.requestPointerLock) return false;
  try {
    const request = canvas.requestPointerLock();
    void request.catch(onFailure);
    return true;
  } catch {
    onFailure();
    return false;
  }
}

export default function GalleryPreview() {
  const galleryAsset = useGalleryAsset();
  const input = useRef<NavigationInput>({
    move: { x: 0, y: 0 },
    look: { x: 0, y: 0 },
  });
  const galleryMusic = useRef<HTMLAudioElement | null>(null);
  const [entered, setEntered] = useState(false);
  const resumeButton = useRef<HTMLButtonElement>(null);
  const [walking, setWalking] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [hintVisible, setHintVisible] = useState(true);
  const [mouseNotice, setMouseNotice] = useState("");
  const [stops, setStops] = useState<TourStop[]>([]);
  const [mapOpen, setMapOpen] = useState(false);
  const [tourIndex, setTourIndex] = useState<number | null>(null);
  const [tourPlaying, setTourPlaying] = useState(false);
  const [tourMoving, setTourMoving] = useState(false);
  const [tourComplete, setTourComplete] = useState(false);
  const [travel, setTravel] = useState<TravelRequest | null>(null);
  const [currentStop, setCurrentStop] = useState<string | null>("entrance");
  const [position, setPosition] = useState<[number, number, number]>([
    0, 1.65, 6,
  ]);
  const serial = useRef(0);
  const [jumpKey, setJumpKey] = useState(0);
  const [tourNotice, setTourNotice] = useState("");
  const onCatalog = useCallback((items: TourStop[]) => setStops(items), []);
  const onPosition = useCallback(
    (point: [number, number, number]) => setPosition(point),
    [],
  );
  const onArrive = useCallback(
    (stopId: string, kind: TravelRequest["kind"]) => {
      setCurrentStop(stopId);
      setTravel(null);
      setTourMoving(false);
      if (kind === "jump") {
        setWalking(true);
        setHintVisible(true);
        setMouseNotice(
          "You’re at the viewing position. Click the scene to capture the mouse.",
        );
      }
    },
    [],
  );
  const onTravelError = useCallback((message: string) => {
    setTourNotice(message);
    setTourPlaying(false);
    setTourMoving(false);
    setTravel(null);
  }, []);
  const pause = useCallback(() => {
    setWalking(false);
    setTourPlaying(false);
    forgetNarrationMusic();
    galleryMusic.current?.pause();
  }, []);
  const playGalleryMusic = useCallback(() => {
    const music = galleryMusic.current;
    if (!music || !music.paused) return;
    void music.play().catch(() => {
      /* Browsers block autoplay until the visitor interacts with the gallery. */
    });
  }, []);
  const [dragLookOnly, setDragLookOnly] = useState(true);
  const pointerLockFailed = useCallback(() => {
    setHintVisible(true);
    setMouseNotice(
      "Mouse capture was blocked. Click the scene to activate it, or drag to look.",
    );
  }, []);
  const pointerLockChanged = useCallback((locked: boolean) => {
    if (locked) setMouseNotice("");
  }, []);
  const acquireMouseLook = useCallback((captureMouse: boolean) => {
    if (!captureMouse || !supportsPointerLook()) return;
    requestPointerLook(pointerLockFailed);
  }, [pointerLockFailed]);
  const beginWalk = useCallback(
    (captureMouse = true) => {
      setDragLookOnly(!captureMouse);
      setEntered(true);
      setMapOpen(false);
      setTourIndex(null);
      setTourPlaying(false);
      setTravel(null);
      setTourComplete(false);
      setTourNotice("");
      setWalking(true);
      setHintVisible(true);
      setMouseNotice("");
      playGalleryMusic();
      acquireMouseLook(captureMouse);
    },
    [acquireMouseLook, playGalleryMusic],
  );
  const resumeWalk = useCallback(
    (captureMouse = true) => {
      setDragLookOnly(!captureMouse);
      setWalking(true);
      setHintVisible(true);
      setMouseNotice("");
      playGalleryMusic();
      acquireMouseLook(captureMouse);
    },
    [acquireMouseLook, playGalleryMusic],
  );
  const [touchControls, setTouchControls] = useState(false);
  const [ready, setReady] = useState(false);
  const [sceneFailed, setSceneFailed] = useState(false);
  const [help, setHelp] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [exhibitIds, setExhibitIds] = useState<string[]>([]);
  const [hovered, setHovered] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const onReady = useCallback(() => {
    setSceneFailed(false);
    setReady(true);
  }, []);
  const onFailure = useCallback((error: unknown) => {
    setReady(false);
    setSceneFailed(true);
    reportGalleryAssetParseFailure(error);
  }, []);
  const retryLoading = useCallback(() => {
    setReady(false);
    setSceneFailed(false);
    void retryGalleryAsset().catch(() => {
      // The shared store exposes the error to this loading screen.
    });
  }, []);
  const failed = sceneFailed || galleryAsset.phase === "error";
  // Opening an exhibit pauses walking (which releases mouse lock) and the
  // tour. The camera is not moved, so closing returns to the same view.
  const onSelect = useCallback((id: string) => {
    const active = document.activeElement;
    opener.current =
      active instanceof HTMLElement && active.tagName !== "CANVAS" ? active : null;
    setWalking(false);
    setTourPlaying(false);
    setMapOpen(false);
    setHelp(false);
    setHovered(null);
    setSelected(id);
  }, []);
  const onHover = useCallback((id: string | null) => setHovered(id), []);
  const onExhibits = useCallback((ids: string[]) => setExhibitIds(ids), []);
  const closeExhibit = useCallback(() => {
    const returnTo = opener.current;
    setSelected(null);
    if (tourIndex === null) {
      // Back to walking in drag-look mode: the mouse is never recaptured.
      resumeWalk(false);
      setMouseNotice("Back in the gallery. Drag to look; walk with WASD or the joystick.");
    }
    if (returnTo?.isConnected)
      requestAnimationFrame(() => returnTo.focus({ preventScroll: true }));
  }, [tourIndex, resumeWalk]);
  const goToStop = useCallback(
    (index: number, kind: TravelRequest["kind"]) => {
      const stop = stops[index];
      if (!stop) return;
      setEntered(true);
      setWalking(false);
      setMapOpen(false);
      setHelp(false);
      setSelected(null);
      setTourNotice("");
      setTourComplete(false);
      playGalleryMusic();
      const request = { serial: ++serial.current, stopId: stop.id, kind };
      setTravel(request);
      if (kind === "tour") {
        setTourIndex(index);
        setTourPlaying(true);
        setTourMoving(true);
      } else {
        setTourIndex(null);
        setTourPlaying(false);
        setJumpKey(request.serial);
      }
    },
    [stops, playGalleryMusic],
  );
  const beginTour = () => goToStop(0, "tour");
  const openMap = () => {
    pause();
    setHelp(false);
    setSelected(null);
    setMapOpen(true);
  };
  const closeMap = useCallback(() => {
    setMapOpen(false);
    if (tourIndex === null) resumeWalk();
  }, [tourIndex, resumeWalk]);
  useEffect(() => {
    if (
      !tourPlaying ||
      tourMoving ||
      tourIndex === null ||
      mapOpen ||
      help ||
      selected !== null
    )
      return;
    const timer = window.setTimeout(() => {
      if (tourIndex + 1 < stops.length) goToStop(tourIndex + 1, "tour");
      else {
        setTourPlaying(false);
        setTourComplete(true);
      }
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [
    tourPlaying,
    tourMoving,
    tourIndex,
    mapOpen,
    help,
    selected,
    stops.length,
    goToStop,
  ]);
  useEffect(() => {
    if (!walking) return;
    const timer = window.setTimeout(() => setHintVisible(false), 9000);
    return () => window.clearTimeout(timer);
  }, [walking]);
  useEffect(() => {
    if (
      entered &&
      !walking &&
      !help &&
      !mapOpen &&
      tourIndex === null &&
      selected === null &&
      !travel
    )
      resumeButton.current?.focus();
  }, [entered, walking, help, mapOpen, tourIndex, selected, travel]);
  useEffect(() => {
    const media = matchMedia(TOUCH_CONTROLS_QUERY);
    const sync = () => setTouchControls(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  const overlayOpen = help || selected !== null || mapOpen;
  return (
    <main
      className={`gallery-page${entered ? " gallery-page--entered" : ""}${
        overlayOpen ? " gallery-page--overlay" : ""
      }`}
    >
      <audio
        ref={galleryMusic}
        src={LOCAL_ASSETS.galleryMusic}
        loop
        // Streams from the moment the visitor enters (play), instead of
        // fetching 6 MB while the room is still loading.
        preload="none"
      />
      <section
        className={`gallery-welcome${entered ? " gallery-welcome--entered" : ""}`}
        aria-label="Welcome to AZANIA"
        aria-hidden={entered}
        inert={entered}
      >
        <div className="gallery-welcome-top">
          <span>AZANIA / VIRTUAL GALLERY</span>
          <Link href="/">Back to website</Link>
        </div>
        <div className="gallery-welcome-content">
          <span className="gallery-welcome-kicker">
            AN INDEPENDENT PERSPECTIVE ON ART
          </span>
          <h1>AZANIA</h1>
          <p className="gallery-welcome-tagline">Art, beyond the frame.</p>
          <p className="gallery-welcome-description">
            A space for art, culture and the stories they carry.
            <br />
            Come curious. Take your time.
          </p>
          <button
            className="gallery-enter-button"
            disabled={!ready || failed}
            onClick={() => beginWalk()}
          >
            {ready && !failed
              ? "Enter gallery"
              : failed
                ? "Gallery unavailable"
                : "Preparing the gallery…"}
          </button>
          <div className="gallery-welcome-status" role="status">
            {failed ? (
              <>
                <span>The 3D space couldn’t load.</span>
                <button onClick={retryLoading}>Try again</button>
                <Link href="/#collection">Browse the collection</Link>
              </>
            ) : ready ? (
              <span>Your visit is ready.</span>
            ) : (
              <LoadingProgress asset={galleryAsset} />
            )}
          </div>
        </div>
        <div className="gallery-welcome-bottom">
          <span>GHANA / EVERYWHERE</span>
          <span>A NEW WAY OF SEEING.</span>
        </div>
      </section>
      <div className="gallery-canvas" aria-hidden={!entered}>
        {galleryAsset.sourceUrl ? (
          <Scene
            source={galleryAsset.sourceUrl}
            interactive
            walking={walking}
            dragLookOnly={dragLookOnly}
            input={input}
            onPause={pause}
            onPointerLockChange={pointerLockChanged}
            onPointerLockError={pointerLockFailed}
            resetKey={resetKey}
            active={
              !help &&
              !mapOpen &&
              selected === null &&
              (!ready || walking || tourPlaying || travel?.kind === "jump")
            }
            travel={travel}
            touring={tourPlaying && !mapOpen && !help && selected === null}
            onCatalog={onCatalog}
            onArrive={onArrive}
            onTravelError={onTravelError}
            onPosition={onPosition}
            onReady={onReady}
            onSelect={onSelect}
            onHover={onHover}
            onExhibits={onExhibits}
            onFailure={onFailure}
          />
        ) : null}
      </div>
      <header className="gallery-header" hidden={!entered}>
        <Link href="/" aria-label="AZANIA home" className="small-logo">
          AZANIA®
        </Link>
        <span>THE GALLERY / WALKTHROUGH</span>
        <div>
          <button
            onClick={openMap}
            aria-expanded={mapOpen}
            aria-label="Gallery map"
          >
            <MapIcon size={17} />
            <span className="gallery-nav-text">Map</span>
          </button>
          <button
            onClick={beginTour}
            disabled={!stops.length}
            aria-label="Start guided tour"
          >
            <Play size={17} />
            <span className="gallery-nav-text">Tour</span>
          </button>
          <button
            onClick={() => {
              const first = hovered ?? exhibitIds[0];
              if (first) onSelect(first);
            }}
            disabled={!exhibitIds.length}
            aria-label="Browse exhibits"
          >
            <Images size={17} />
            <span className="gallery-nav-text">Exhibits</span>
          </button>
          <button
            aria-label="Help"
            aria-expanded={help}
            onClick={() => {
              pause();
              setMapOpen(false);
              setHelp(!help);
              setSelected(null);
            }}
          >
            <HelpCircle size={17} />
            <span className="gallery-nav-text">Help</span>
          </button>
          {(walking || tourPlaying) && (
            <button onClick={pause} aria-label="Pause gallery">
              <Pause size={17} />
              <span className="gallery-nav-text">Pause</span>
            </button>
          )}
          <Link href="/" aria-label="Leave gallery">
            <ArrowLeft size={17} />
            <span className="gallery-nav-text">Leave gallery</span>
          </Link>
        </div>
      </header>
      {entered &&
        ready &&
        !failed &&
        !help &&
        !mapOpen &&
        tourIndex === null &&
        !travel &&
        selected === null &&
        (walking ? (
          <>
            <span className="gallery-crosshair" aria-hidden="true">
              +
            </span>
            {hintVisible && (
              <div
                className={`gallery-walk-hint ${touchControls ? "gallery-walk-hint--joystick" : ""}`}
              >
                <span className="desktop-walk-hint">
                  WASD / arrow keys to walk · Move mouse to look · Esc to pause
                </span>
                <span className="mobile-walk-hint">
                  Drag the joystick to walk · Drag the scene to look
                </span>
                {mouseNotice && <span role="status">{mouseNotice}</span>}
              </div>
            )}
            {hovered && findExhibit(hovered) && (
              <div className="exhibit-hover-hint" role="status">
                <strong>{findExhibit(hovered)?.title}</strong>
                <span>
                  Discover its story ·{" "}
                  {touchControls ? "tap it" : "click or press Enter"}
                </span>
              </div>
            )}
            {touchControls ? <TouchMovement input={input} /> : null}
          </>
        ) : (
          <section className="gallery-pause" aria-label="Gallery paused">
            <div className="gallery-pause-content">
              <span className="gallery-pause-kicker">TAKE A MOMENT</span>
              <h2>
                Your visit
                <br />
                <em>is paused.</em>
              </h2>
              <p>
                The gallery will be here.
                <br />
                Continue whenever you’re ready.
              </p>
              {tourNotice && <p role="status">{tourNotice}</p>}
              <button
                ref={resumeButton}
                className="gallery-enter-button"
                onClick={() => resumeWalk()}
              >
                Continue exploring
              </button>
              <div className="gallery-pause-secondary">
                <button onClick={() => setHelp(true)}>Controls</button>
                <button onClick={openMap}>Gallery map</button>
                <button onClick={beginTour}>Guided tour</button>
                <button
                  onClick={() => {
                    setResetKey((key) => key + 1);
                    setCurrentStop("entrance");
                    beginWalk();
                    setMouseNotice(
                      "Returned to the entrance. Move the mouse to look around.",
                    );
                  }}
                >
                  Return to entrance
                </button>
                <Link href="/">Leave gallery</Link>
              </div>
            </div>
          </section>
        ))}
      {jumpKey > 0 && (
        <div
          key={jumpKey}
          className="gallery-view-transition"
          aria-hidden="true"
        />
      )}
      {mapOpen && (
        <GalleryMap
          stops={stops}
          currentId={currentStop}
          position={position}
          onClose={closeMap}
          onVisit={(index) => goToStop(index, "jump")}
          onTour={beginTour}
        />
      )}
      {tourIndex !== null && !mapOpen && !help && selected === null && (
        <section className="gallery-tour-bar" aria-label="Guided tour">
          <div className="gallery-tour-caption" aria-live="polite">
            <span>
              GUIDED TOUR · {tourIndex + 1} OF {stops.length}
            </span>
            <h2>{stops[tourIndex]?.title}</h2>
            <p>
              {tourNotice ||
                (tourComplete
                  ? "Tour complete. Keep exploring at your own pace."
                  : !tourPlaying
                    ? "Tour paused. Continue when you’re ready."
                    : tourMoving
                      ? "Making our way to the display…"
                      : "Take a closer look. We’ll continue shortly.")}
            </p>
          </div>
          <div className="gallery-tour-actions">
            <button
              aria-label="Previous tour stop"
              disabled={tourIndex === 0}
              onClick={() => goToStop(tourIndex - 1, "tour")}
            >
              <ChevronLeft size={20} />
            </button>
            <button
              aria-label={
                tourComplete
                  ? "Restart guided tour"
                  : tourPlaying
                    ? "Pause tour"
                    : "Resume tour"
              }
              onClick={() =>
                tourComplete ? beginTour() : setTourPlaying((value) => !value)
              }
            >
              {tourPlaying ? <Pause size={20} /> : <Play size={20} />}
            </button>
            <button
              aria-label="Next tour stop"
              disabled={tourIndex === stops.length - 1}
              onClick={() => goToStop(tourIndex + 1, "tour")}
            >
              <ChevronRight size={20} />
            </button>
            <button
              className="gallery-tour-manual"
              onClick={() => {
                setTourIndex(null);
                setTourPlaying(false);
                setTourMoving(false);
                resumeWalk();
              }}
            >
              Walk yourself
            </button>
          </div>
        </section>
      )}
      {tourNotice && tourIndex === null && !mapOpen && (
        <div className="gallery-navigation-notice" role="status">
          {tourNotice}
        </div>
      )}
      {help && (
        <GallerySidePanel
          closeLabel="Close help"
          onClose={() => {
            setHelp(false);
            resumeWalk();
          }}
          footer={
            <button
              className="pill-button gallery-panel__cta"
              onClick={() => {
                setHelp(false);
                resumeWalk();
              }}
            >
              Back to the room <ArrowUpRight size={18} />
            </button>
          }
        >
          <span className="eyebrow">YOUR FIRST LOOK</span>
          <h1>A space to explore.</h1>
          <p>
            Select Enter gallery, then use W/A/S/D or arrow keys to move and
            move the mouse to look around. Press Escape to release the cursor
            for Map, Tour and Help and pause your walk.
          </p>
          <p>
            On a touch screen, drag the joystick to walk and drag the scene with
            another finger to look. Walls and exhibits block your path. Click or
            tap a painting or object, or press Enter when its name appears, to
            discover its story. Exhibits in the header lists them all.
          </p>
          <button
            className="underlined-link"
            aria-pressed={touchControls}
            onClick={() => setTouchControls((value) => !value)}
          >
            {touchControls
              ? "Hide on-screen joystick"
              : "Show on-screen joystick"}
          </button>
        </GallerySidePanel>
      )}
      {selected !== null && (
        <ExhibitView
          ids={exhibitIds}
          currentId={selected}
          onChange={setSelected}
          onClose={closeExhibit}
          music={galleryMusic}
        />
      )}
      <span className="gallery-build-note" hidden={!entered}>
        AZANIA / EXHIBITION IN DEVELOPMENT
      </span>
    </main>
  );
}
