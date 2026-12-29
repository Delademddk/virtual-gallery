/**
 * The gallery's mixing rules, as pure functions (unit-tested in
 * tests/galleryAudio.test.mjs; the browser side is galleryAudio.ts).
 *
 * - Music only ever starts after the visitor has interacted with the page.
 * - Under an ordinary audio guide the music keeps playing quietly ("ducked"),
 *   unless the visitor chose narration only.
 * - A guide that has its own music bed (the approved Mansa Musa mix) silences
 *   the background music completely, so two pieces of music never overlap.
 * - When the guide stops, the music returns to the level it had before, from
 *   the same position (the track is paused, never restarted).
 * - Playlist: each track plays once, then the next; after the last, the first
 *   again. A single track repeats.
 */

/** What any audio guide is doing right now. */
export type NarrationState = "none" | "speech" | "speech-with-music-bed";

export type MixInput = {
  /** The visitor has pressed something on the page (browsers require it). */
  unlocked: boolean;
  /** The gallery wants music now (exploring, touring, viewing an exhibit). */
  wanted: boolean;
  hasTrack: boolean;
  /** 0–1, the visitor's music volume. */
  volume: number;
  muted: boolean;
  /** Per-track loudness correction from src/data/music.ts. */
  trackGain: number;
  narration: NarrationState;
  background: "music" | "narration-only";
};

/** Music under speech: about −14 dB, quiet enough to follow every word. */
export const DUCK_FACTOR = 0.2;
/** Seconds to fade the music down when speech starts, and back up after. */
export const DUCK_DOWN_SECONDS = 0.35;
export const DUCK_UP_SECONDS = 1.2;

/** The music gain to aim for (0 = silent), and whether the track should play. */
export function musicMix(input: MixInput): { gain: number; play: boolean } {
  const silent = { gain: 0, play: false };
  if (!input.unlocked || !input.hasTrack || input.muted || input.volume <= 0)
    return silent;
  const full = Math.min(1, Math.max(0, input.volume)) * input.trackGain;
  switch (input.narration) {
    case "speech-with-music-bed":
      return silent;
    case "speech":
      // A guide can be played from a paused gallery: the quiet bed still runs
      // under it (the visitor asked for audio), unless they chose narration only.
      return input.background === "music"
        ? { gain: full * DUCK_FACTOR, play: true }
        : silent;
    default:
      return input.wanted ? { gain: full, play: true } : silent;
  }
}

/** The strongest narration state among several players (only one plays at a time). */
export function combineNarration(states: Iterable<NarrationState>): NarrationState {
  let result: NarrationState = "none";
  for (const state of states) {
    if (state === "speech-with-music-bed") return state;
    if (state === "speech") result = "speech";
  }
  return result;
}

/**
 * The next track to play in a queue, stepping `direction` (1 forward, −1
 * back) from `index` and wrapping round, skipping tracks that failed to load.
 * −1 when every track failed (then nothing plays; nothing is retried).
 */
export function stepQueue(
  length: number,
  index: number,
  direction: 1 | -1,
  failed: (index: number) => boolean = () => false,
): number {
  if (length <= 0) return -1;
  for (let step = 1; step <= length; step++) {
    const candidate = (((index + direction * step) % length) + length) % length;
    if (!failed(candidate)) return candidate;
  }
  return -1;
}
