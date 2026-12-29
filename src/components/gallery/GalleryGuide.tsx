"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";

/** How this visitor controls the gallery; the guide's wording follows it. */
export type GuideDevice = "mouse-look" | "drag-look" | "touch";

type Step = {
  title: string;
  body: string;
  /** CSS selector of the control to highlight; centred when absent. */
  target?: string;
  keys?: string[];
};

const SESSION_KEY = "azania:gallery-guide:v1";
let seenInMemory = false;

/** Whether the guide has already been shown in this browser tab. */
export function guideSeen() {
  if (seenInMemory) return true;
  try {
    return sessionStorage.getItem(SESSION_KEY) === "seen";
  } catch {
    return false;
  }
}

export function rememberGuide() {
  seenInMemory = true;
  try {
    sessionStorage.setItem(SESSION_KEY, "seen");
  } catch {
    /* Private storage can be unavailable; the in-memory flag still works. */
  }
}

function stepsFor(device: GuideDevice): Step[] {
  const touch = device === "touch";
  return [
    touch
      ? {
          title: "Walk",
          body: "Drag the joystick to walk. Walls and displays block your path.",
          target: ".movement-joystick",
        }
      : {
          title: "Walk",
          body: "Hold W A S D or the arrow keys to walk. Walls and displays block your path.",
          keys: ["W", "A", "S", "D"],
        },
    touch
      ? {
          title: "Look around",
          body: "Drag anywhere on the scene with one finger to look around.",
        }
      : device === "mouse-look"
        ? {
            title: "Look around",
            body: "Move the mouse to look. The cursor hides while you explore. Prefer to keep it? Drag-to-look is in the controls: hold the mouse button and drag.",
          }
        : {
            title: "Look around",
            body: "Hold the mouse button and drag the scene to look. The cursor stays visible between drags.",
          },
    touch
      ? {
          title: "Pause and menus",
          body: "Tap Pause to stop walking and open the controls: map, tour, exhibits and help.",
          target: '[data-guide="pause"]',
        }
      : device === "mouse-look"
        ? {
            title: "Show the cursor",
            body: "Press Esc at any time to show the cursor, stop walking and open the controls. Choose Resume exploring to carry on.",
            target: '[data-guide="pause"]',
            keys: ["Esc"],
          }
        : {
            title: "Pause and menus",
            body: "Your cursor stays free, so the menu works at any time. Press Esc or Pause to stop walking and open the controls.",
            target: '[data-guide="pause"]',
            keys: ["Esc"],
          },
    {
      title: "Map",
      body: "Open the map to see where you are and jump straight to a display.",
      target: '[data-guide="map"]',
    },
    {
      title: "Guided tour",
      body: "Let the tour walk you from display to display. Pause it, skip a stop or take over whenever you like.",
      target: '[data-guide="tour"]',
    },
    {
      title: "Exhibits",
      body: touch
        ? "Browse every painting and object here, or tap one in the room. Press Play where an audio guide is available."
        : "Browse every painting and object here, or click one in the room (or press Enter when its name appears). Press Play where an audio guide is available.",
      target: '[data-guide="exhibits"]',
    },
  ];
}

const MARGIN = 16;
const GAP = 14;

type Layout = {
  spot: { left: number; top: number; width: number; height: number } | null;
  card: { left: number; top: number };
};

/**
 * A short, skippable walkthrough of the gallery controls. The page keeps the
 * camera and movement paused while it is open.
 */
export default function GalleryGuide({
  device,
  finishLabel,
  onFinish,
  onSkip,
}: {
  device: GuideDevice;
  /** The last step's main button, e.g. "Start exploring". */
  finishLabel: string;
  onFinish: () => void;
  onSkip: () => void;
}) {
  const steps = stepsFor(device);
  const [index, setIndex] = useState(0);
  const [layout, setLayout] = useState<Layout | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const step = steps[index];
  const last = index === steps.length - 1;

  const place = useCallback(() => {
    const node = card.current;
    if (!node) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = node.offsetWidth;
    const height = node.offsetHeight;
    const target = step.target
      ? document.querySelector<HTMLElement>(step.target)
      : null;
    const rect = target?.getBoundingClientRect();
    if (!rect || rect.width === 0) {
      setLayout({
        spot: null,
        card: {
          left: Math.max(MARGIN, (vw - width) / 2),
          top: Math.max(MARGIN, (vh - height) / 2),
        },
      });
      return;
    }
    const pad = 6;
    const spot = {
      left: rect.left - pad,
      top: rect.top - pad,
      width: rect.width + pad * 2,
      height: rect.height + pad * 2,
    };
    const below = spot.top + spot.height + GAP;
    const above = spot.top - GAP - height;
    const top =
      below + height <= vh - MARGIN || above < MARGIN
        ? Math.min(below, vh - MARGIN - height)
        : above;
    const centre = rect.left + rect.width / 2 - width / 2;
    setLayout({
      spot,
      card: {
        left: Math.min(Math.max(MARGIN, centre), vw - MARGIN - width),
        top: Math.max(MARGIN, top),
      },
    });
  }, [step.target]);

  useLayoutEffect(() => {
    place();
    primary.current?.focus({ preventScroll: true });
  }, [index, place]);

  useEffect(() => {
    window.addEventListener("resize", place);
    const observer = new ResizeObserver(place);
    if (card.current) observer.observe(card.current);
    return () => {
      window.removeEventListener("resize", place);
      observer.disconnect();
    };
  }, [place]);

  const next = () => (last ? onFinish() : setIndex((i) => i + 1));
  const back = () => setIndex((i) => Math.max(0, i - 1));

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onSkip();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      next();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      back();
    } else if (e.key === "Tab") {
      // Keep keyboard focus inside the guide.
      const items = card.current?.querySelectorAll<HTMLElement>("button");
      if (!items?.length) return;
      const first = items[0];
      const end = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        end.focus();
      } else if (!e.shiftKey && document.activeElement === end) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  return (
    <div className="gallery-guide" onKeyDown={onKeyDown}>
      {/* Blocks clicks on the room and controls while the guide is open. */}
      <div
        className={`gallery-guide__scrim${layout?.spot ? "" : " gallery-guide__scrim--full"}`}
        aria-hidden="true"
      />
      {layout?.spot && (
        <div
          className="gallery-guide__spot"
          aria-hidden="true"
          style={
            {
              "--spot-left": `${layout.spot.left}px`,
              "--spot-top": `${layout.spot.top}px`,
              "--spot-width": `${layout.spot.width}px`,
              "--spot-height": `${layout.spot.height}px`,
            } as CSSProperties
          }
        />
      )}
      <div
        ref={card}
        className="gallery-guide__card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="gallery-guide-title"
        aria-describedby="gallery-guide-body"
        style={
          layout
            ? { left: layout.card.left, top: layout.card.top }
            : // Not yet placed: invisible but still focusable.
              { opacity: 0, left: 0, top: 0 }
        }
      >
        <div className="gallery-guide__top">
          <span className="gallery-guide__count">
            Step {index + 1} of {steps.length}
          </span>
          <button type="button" className="gallery-guide__skip" onClick={onSkip}>
            Skip guide
          </button>
        </div>
        <h2 id="gallery-guide-title">{step.title}</h2>
        <p id="gallery-guide-body" aria-live="polite">
          {step.body}
        </p>
        {step.keys && (
          <div className="gallery-guide__keys" aria-hidden="true">
            {step.keys.map((key) => (
              <kbd key={key}>{key}</kbd>
            ))}
          </div>
        )}
        <div className="gallery-guide__dots" aria-hidden="true">
          {steps.map((item, i) => (
            <span key={item.title} className={i === index ? "is-current" : undefined} />
          ))}
        </div>
        <div className="gallery-guide__actions">
          {index > 0 ? (
            <button type="button" className="gallery-guide__back" onClick={back}>
              Back
            </button>
          ) : (
            <span />
          )}
          <button
            ref={primary}
            type="button"
            className="gallery-guide__next"
            onClick={next}
          >
            {last ? finishLabel : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
