"use client";

import { useSyncExternalStore } from "react";
import { createPreferenceStore } from "@/lib/galleryPreferences";
import { MUSIC_CHOICE_IDS } from "@/src/data/music";

export const preferenceStore = createPreferenceStore({
  storage: () => (typeof localStorage === "undefined" ? undefined : localStorage),
  // Single tracks and the playlist; a stored choice that no longer exists
  // (or a disabled track) falls back to the default.
  knownTracks: MUSIC_CHOICE_IDS,
});

export function useGalleryPreferences() {
  return useSyncExternalStore(
    preferenceStore.subscribe,
    preferenceStore.get,
    preferenceStore.getServer,
  );
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(listener: () => void) {
  const media = matchMedia(REDUCED_MOTION);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

/** The device's reduced-motion setting, kept up to date. */
export function useReducedMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => matchMedia(REDUCED_MOTION).matches,
    () => false,
  );
}
