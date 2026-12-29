/**
 * Visitor preferences for the gallery: view, walking and sound. Kept in
 * localStorage, so they survive across visits on this device, and exposed as
 * a tiny external store for useSyncExternalStore.
 *
 * No path aliases here: the Node unit tests import this file directly.
 */

export type NarrationBackground = "music" | "narration-only";

export type GalleryPreferences = {
  /** Vertical field of view, in degrees. */
  fov: number;
  /** Subtle head sway while walking. Off unless the visitor turns it on. */
  walkSway: boolean;
  /** Soft footstep sounds while walking. Off unless the visitor turns it on. */
  footsteps: boolean;
  /**
   * Stable camera: no sway, and guided moves cut to the next view instead of
   * gliding. Forced on when the device asks for reduced motion.
   */
  stableCamera: boolean;
  /** A track id from src/data/music.ts, "playlist" (the gallery playlist) or "none". */
  musicTrack: string;
  /** 0–1. */
  musicVolume: number;
  musicMuted: boolean;
  /** What plays under an audio guide. */
  narrationBackground: NarrationBackground;
};

export const FOV_RANGE = { min: 50, max: 90, step: 1, default: 65 } as const;
/**
 * Music for a visitor who hasn't chosen any: the gallery playlist (Satie →
 * Debussy → Evolving Drone, then again; `PLAYLIST_ID` in src/data/music.ts,
 * checked by npm test). A saved choice, including "none", always wins.
 */
export const DEFAULT_MUSIC_TRACK = "playlist";

export const DEFAULT_PREFERENCES: GalleryPreferences = Object.freeze({
  fov: FOV_RANGE.default,
  walkSway: false,
  footsteps: false,
  stableCamera: false,
  musicTrack: DEFAULT_MUSIC_TRACK,
  musicVolume: 0.6,
  musicMuted: false,
  narrationBackground: "music",
});

const STORAGE_KEY = "azania:gallery-preferences:v1";

export function clampFov(value: unknown) {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return FOV_RANGE.default;
  return Math.round(Math.min(FOV_RANGE.max, Math.max(FOV_RANGE.min, number)));
}

function clamp01(value: unknown, fallback: number) {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(1, Math.max(0, number));
}

/**
 * Turns whatever was stored (possibly from an older version, edited by hand
 * or corrupt) into complete, valid preferences. Unknown music tracks fall
 * back to the default track.
 */
export function parsePreferences(
  raw: unknown,
  knownTracks: readonly string[] = [],
): GalleryPreferences {
  let data: Record<string, unknown> = {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") data = parsed;
    } catch {
      data = {};
    }
  } else if (raw && typeof raw === "object") data = raw as Record<string, unknown>;
  const bool = (key: keyof GalleryPreferences) =>
    typeof data[key] === "boolean" ? (data[key] as boolean) : (DEFAULT_PREFERENCES[key] as boolean);
  const track =
    typeof data.musicTrack === "string" &&
    (data.musicTrack === "none" || !knownTracks.length || knownTracks.includes(data.musicTrack))
      ? data.musicTrack
      : DEFAULT_PREFERENCES.musicTrack;
  return {
    fov: clampFov(data.fov ?? DEFAULT_PREFERENCES.fov),
    walkSway: bool("walkSway"),
    footsteps: bool("footsteps"),
    stableCamera: bool("stableCamera"),
    musicTrack: track,
    musicVolume: clamp01(data.musicVolume, DEFAULT_PREFERENCES.musicVolume),
    musicMuted: bool("musicMuted"),
    narrationBackground:
      data.narrationBackground === "narration-only" ? "narration-only" : "music",
  };
}

/**
 * Whether walking sway may run. Never with a stable camera or when the
 * device asks for reduced motion, whatever the sway setting says.
 */
export function swayAllowed(preferences: GalleryPreferences, reducedMotion: boolean) {
  return preferences.walkSway && !preferences.stableCamera && !reducedMotion;
}

type Listener = () => void;

export function createPreferenceStore({
  storage,
  knownTracks = [],
}: {
  storage?: () => Pick<Storage, "getItem" | "setItem"> | undefined;
  knownTracks?: readonly string[];
} = {}) {
  const read = () => {
    try {
      return storage?.()?.getItem(STORAGE_KEY) ?? null;
    } catch {
      return null;
    }
  };
  let current: GalleryPreferences | null = null;
  const listeners = new Set<Listener>();
  const get = () => {
    if (!current) current = parsePreferences(read(), knownTracks);
    return current;
  };
  return {
    get,
    getServer: () => DEFAULT_PREFERENCES as GalleryPreferences,
    subscribe(listener: Listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update(patch: Partial<GalleryPreferences>) {
      current = parsePreferences({ ...get(), ...patch }, knownTracks);
      try {
        storage?.()?.setItem(STORAGE_KEY, JSON.stringify(current));
      } catch {
        // Private browsing or a full disk: keep the setting for this visit.
      }
      listeners.forEach((listener) => listener());
    },
  };
}
