"use client";

import { X } from "lucide-react";

export type HintDevice = "touch" | "mouse-look" | "drag-look";

const SESSION_KEY = "azania:control-hint:v1";
let doneInMemory = false;

/** Whether the visitor has finished with (or dismissed) the hint this session. */
export function controlHintDone() {
  if (doneInMemory) return true;
  try {
    return sessionStorage.getItem(SESSION_KEY) === "done";
  } catch {
    return false;
  }
}

export function rememberControlHint(done: boolean) {
  doneInMemory = done;
  try {
    if (done) sessionStorage.setItem(SESSION_KEY, "done");
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* Private storage can be unavailable; the in-memory flag still works. */
  }
}

const TEXT: Record<HintDevice, { walk: string; look: string; more: string }> = {
  touch: {
    walk: "Joystick to walk",
    look: "drag the view to look",
    more: "Pause for map and help",
  },
  "mouse-look": {
    walk: "W A S D or arrow keys to walk",
    look: "move the mouse to look",
    more: "Esc for controls",
  },
  "drag-look": {
    walk: "W A S D or arrow keys to walk",
    look: "drag to look",
    more: "Esc for controls",
  },
};

/**
 * A small, dismissible reminder of the controls, shown when exploring starts.
 * `nudge` replaces it with one contextual line (e.g. only how to walk).
 */
export default function ControlHint({
  device,
  nudge,
  onDismiss,
}: {
  device: HintDevice;
  nudge?: string | null;
  onDismiss: () => void;
}) {
  const text = TEXT[device];
  return (
    <section
      className={`gallery-hint-card${device === "touch" ? " gallery-hint-card--touch" : ""}${nudge ? " gallery-hint-card--nudge" : ""}`}
      aria-label="Controls hint"
    >
      <p role="status">
        {nudge ?? (
          <>
            <span>{text.walk}</span>
            <span aria-hidden="true"> · </span>
            <span>{text.look}</span>
            <span aria-hidden="true"> · </span>
            <span>{text.more}</span>
          </>
        )}
      </p>
      <button type="button" aria-label="Dismiss controls hint" onClick={onDismiss}>
        <X size={18} aria-hidden="true" />
      </button>
    </section>
  );
}
