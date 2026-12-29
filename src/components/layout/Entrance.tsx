"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";

const SESSION_KEY = "azania:first-look:v1";
let seenInMemory = false;
const cards = [
  {
    title: "Objects",
    image: "/images/artifacts/golden-stool.jpg",
    alt: "Golden stool rendered from the gallery model",
    kind: "object",
  },
  {
    title: "Artworks",
    image: "/images/paintings/Portrait%20of%20Queen%20Nzinga.jpg",
    alt: "Team-uploaded portrait image displayed in the gallery",
    kind: "artwork",
  },
  {
    title: "The space",
    image: "/images/hero/gallery-space-card.jpg",
    alt: "Carved figures, drums and the golden stool on the western display of the AZANIA gallery",
    kind: "space",
  },
];

function remember() {
  seenInMemory = true;
  try {
    sessionStorage.setItem(SESSION_KEY, "seen");
  } catch {
    /* Private storage can be unavailable. */
  }
}

export default function Entrance() {
  const dialog = useRef<HTMLDialogElement>(null);
  const skip = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restore = useRef<(() => void) | null>(null);
  const leaving = useRef(false);
  const [closing, setClosing] = useState(false);

  const finish = useCallback(() => {
    remember();
    dialog.current?.close();
    restore.current?.();
    document
      .querySelector<HTMLElement>("#homepage-main")
      ?.focus({ preventScroll: true });
  }, []);

  const dismiss = useCallback(
    (animate: boolean) => {
      if (leaving.current) return;
      leaving.current = true;
      if (!animate || matchMedia("(prefers-reduced-motion: reduce)").matches) {
        finish();
        return;
      }
      setClosing(true);
      document.documentElement.classList.add("azania-home-arriving");
      // Dismissal does not depend on an animationend event firing.
      timer.current = setTimeout(finish, 400);
    },
    [finish],
  );

  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let stored = false;
    try {
      stored = sessionStorage.getItem(SESSION_KEY) === "seen";
    } catch {
      /* Use the in-memory fallback. */
    }
    if (seenInMemory || stored || window.location.hash || reduce.matches) {
      if (reduce.matches) remember();
      return;
    }
    const node = dialog.current;
    if (!node || typeof node.showModal !== "function") return;
    const previousOverflow = document.body.style.overflow;
    restore.current = () => {
      document.body.style.overflow = previousOverflow;
    };
    try {
      node.showModal();
      document.body.style.overflow = "hidden";
      skip.current?.focus({ preventScroll: true });
    } catch {
      remember();
      restore.current();
      return;
    }
    const preference = () => {
      if (reduce.matches) dismiss(false);
    };
    reduce.addEventListener("change", preference);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      reduce.removeEventListener("change", preference);
      node.close();
      restore.current?.();
      document.documentElement.classList.remove("azania-home-arriving");
    };
  }, [dismiss]);

  return (
    <dialog
      ref={dialog}
      className={`azania-entrance ${closing ? "azania-entrance--leaving" : ""}`}
      aria-labelledby="entrance-title"
      aria-describedby="entrance-description"
      onCancel={(event) => {
        event.preventDefault();
        dismiss(false);
      }}
    >
      <div className="entrance-layout">
        <header className="entrance-top">
          <span>AZANIA / A FIRST LOOK</span>
          <button
            ref={skip}
            type="button"
            className="entrance-skip"
            onClick={() => dismiss(false)}
          >
            Skip intro
          </button>
        </header>
        <div className="entrance-main">
          <p className="entrance-kicker">A space for art and discovery</p>
          <h1 id="entrance-title">AZANIA</h1>
          <p className="entrance-tagline">Art, beyond the frame.</p>
          <div className="entrance-cards">
            {cards.map((card, index) => (
              <figure
                key={card.title}
                className={`entrance-card entrance-card--${card.kind}`}
                style={{ "--card": index } as CSSProperties}
              >
                <div>
                  <img
                    src={card.image}
                    alt={card.alt}
                    width={480}
                    height={360}
                    loading="eager"
                  />
                </div>
                <figcaption>{card.title}</figcaption>
              </figure>
            ))}
          </div>
          <p id="entrance-description">
            Objects. Stories. A space to explore.
            <br />
            <span>Walk through the collection at your own pace.</span>
          </p>
          <button
            type="button"
            className="entrance-enter"
            onClick={() => dismiss(true)}
          >
            Explore AZANIA
          </button>
        </div>
        <footer className="entrance-credit">
          CSSD 315 <span aria-hidden="true">·</span> Group project
        </footer>
      </div>
      <div className="entrance-weave" aria-hidden="true" />
    </dialog>
  );
}
