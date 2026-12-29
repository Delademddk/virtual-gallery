"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { versioned } from "@/lib/assets";
import { resolveMusic } from "@/src/data/music";
import { useGalleryPreferences } from "@/src/hooks/useGalleryPreferences";
import { galleryAudio } from "@/lib/galleryAudio";
import { OFFLINE_UPDATED_EVENT, readPackStatus } from "@/lib/offlinePack";

/**
 * Which music can play right now. Online, every approved track. Offline, only
 * the tracks saved with the offline copy: the others are marked "not
 * downloaded" in Settings and never started, so playback can't fail.
 * `failed` lists tracks that failed to load anyway (the browser can report
 * being online without a working connection).
 */
const NONE: readonly string[] = [];

export function useMusicAvailability() {
  const [online, setOnline] = useState(true);
  // Track ids saved with a complete offline copy; null when there is none.
  const [saved, setSaved] = useState<readonly string[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    const read = () => {
      setOnline(navigator.onLine);
      if (typeof caches === "undefined") return;
      readPackStatus(caches)
        .then((status) => {
          if (!cancelled) setSaved(status.state === "available" ? status.pointer.includes.music : null);
        })
        .catch(() => undefined);
    };
    read();
    window.addEventListener("online", read);
    window.addEventListener("offline", read);
    window.addEventListener(OFFLINE_UPDATED_EVENT, read);
    return () => {
      cancelled = true;
      window.removeEventListener("online", read);
      window.removeEventListener("offline", read);
      window.removeEventListener(OFFLINE_UPDATED_EVENT, read);
    };
  }, []);

  const failed = useSyncExternalStore(galleryAudio.subscribe, () => galleryAudio.getState().failed, () => NONE);
  const playable = useCallback(
    (id: string) => online || Boolean(saved?.includes(id)),
    [online, saved],
  );
  const downloaded = useCallback((id: string) => Boolean(saved?.includes(id)), [saved]);
  return { online, saved, playable, downloaded, failed };
}

/**
 * The visitor's music choice, resolved: what it plays (`tracks`), what can
 * play right now (`queue`: offline, only downloaded tracks) and what can't
 * (`missing`). Also the mixer's state (current track, Pause, failures).
 */
export function useMusicQueue() {
  const preferences = useGalleryPreferences();
  const availability = useMusicAvailability();
  const choice = useMemo(() => resolveMusic(preferences.musicTrack), [preferences.musicTrack]);
  const { playable } = availability;
  const queue = useMemo(
    () =>
      choice.tracks
        .filter((track) => playable(track.id))
        .map((track) => ({ id: track.id, url: versioned(track.path), gain: track.gain })),
    [choice, playable],
  );
  const missing = useMemo(
    () => choice.tracks.filter((track) => !playable(track.id)),
    [choice, playable],
  );
  const state = useSyncExternalStore(galleryAudio.subscribe, galleryAudio.getState, galleryAudio.getState);
  return { choice, queue, missing, state, availability };
}
