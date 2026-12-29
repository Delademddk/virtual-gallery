/**
 * Background music the visitor can choose in the gallery (Sound settings).
 *
 * Rules for this file (see docs/assets-and-blender.md, "Audio"):
 * - Only add a track the team supplied or whose licence has been checked.
 *   Record its source and licence here and in the docs in the same change.
 * - Never describe a track as culturally specific or authentic unless the team
 *   has verified that. Generic or generated music says so plainly.
 * - `licence` is what the visitor sees. Write "To be confirmed" when it is not
 *   known yet; never guess.
 * - A track whose source or licence is unconfirmed is listed with `disabled`
 *   (the reason the visitor sees): it can't be chosen, played or downloaded.
 * - `gain` evens out loudness between tracks (target about −23 LUFS), so
 *   switching track does not jump in volume. Measured with ffmpeg ebur128.
 *
 * No path aliases here: the Node unit tests import this file directly.
 */
export type MusicTrack = {
  id: string;
  title: string;
  /** Path in public/ (the page adds the content-hash version). */
  path: string;
  /** Who made or supplied it. */
  credit: string;
  /** Where the file came from (shown as a link). */
  sourceUrl?: string;
  licence: string;
  /** The licence text, when it has one (shown as a link). */
  licenceUrl?: string;
  /** Licence not yet confirmed by the team: shown as such in the interface. */
  licencePending?: boolean;
  /** Why the track can't be used yet. Disabled tracks never play. */
  disabled?: string;
  /** One plain sentence on what it sounds like. */
  description: string;
  gain: number;
  bytes: number;
};

export const MUSIC_TRACKS: readonly MusicTrack[] = [
  {
    id: "satie",
    title: "Gymnopédie No. 1 — Erik Satie",
    path: "/audio/music/satie-gymnopedie-no-1.m4a",
    credit: "Piano: Robin Alciatore. Courtesy of Musopen / Wikimedia Commons. Converted to AAC with a fixed volume adjustment; performance unchanged.",
    licence: "Recording released into the public domain by Robin Alciatore.",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Erik_Satie_-_gymnopedies_-_la_1_ere._lent_et_douloureux.ogg",
    licenceUrl: "https://commons.wikimedia.org/wiki/File:Erik_Satie_-_gymnopedies_-_la_1_ere._lent_et_douloureux.ogg#file",
    description: "Slow, spacious solo piano for a quiet gallery visit.",
    gain: 1,
    bytes: 2_980_313,
  },
  {
    id: "debussy",
    title: "Première Arabesque — Claude Debussy",
    path: "/audio/music/debussy-arabesque-no-1.m4a",
    credit: "Piano: Patrizia Prati, live at the Museum of Romanticism, Madrid, 17 May 2016. Via Wikimedia Commons. Converted to AAC with a fixed volume adjustment; distributed under CC BY-SA 4.0.",
    licence: "CC BY-SA 4.0. Credit Patrizia Prati; adaptations remain under the same licence.",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Claude_Debussy_-_Premi%C3%A8re_Arabesque_-_Patrizia_Prati.ogg",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    description: "Flowing solo piano, with a more expressive rise and fall.",
    gain: 1,
    bytes: 4_754_682,
  },
  {
    id: "roaming",
    title: "Roaming track (Afro beat)",
    path: "/audio/aexbeats-safe_free-afro-beat-485507.mp3",
    credit: "Supplied by the AZANIA team (Amankwah Lois Nana Ekua). File name: “aexbeats – safe free afro beat”.",
    licence: "Source and licence to be confirmed by the team.",
    licencePending: true,
    disabled: "Unavailable until the team confirms where this track comes from and its licence.",
    description: "Upbeat instrumental with drums. The gallery’s original walking track.",
    // −15.7 LUFS measured; brought down to about −23.
    gain: 0.43,
    bytes: 5_997_714,
  },
  {
    id: "drone",
    title: "Evolving Drone",
    path: "/audio/music/evolving-drone.mp3",
    credit: "“Evolving Drone” by indigo.cloud (Freesound 360903).",
    sourceUrl: "https://freesound.org/s/360903/",
    licence: "CC0 1.0 (public domain dedication).",
    licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    description: "A slow, sustained chord. Neutral and calm; not tied to any culture.",
    // −22.9 LUFS measured.
    gain: 1,
    bytes: 1_789_053,
  },
  {
    id: "hush",
    title: "Gallery hush",
    path: "/audio/music/gallery-hush.m4a",
    credit:
      "Generated for AZANIA with ffmpeg from plain tones and filtered noise (AI-assisted; no samples or third-party material).",
    licence: "Original to the project; the team chooses its licence.",
    description: "A very quiet room tone with a soft, low chord. Generic, not cultural.",
    // −19.7 LUFS measured.
    gain: 0.7,
    bytes: 983_881,
  },
] as const;

/** Tracks visitors can choose: approved ones only. */
export const PLAYABLE_TRACKS = MUSIC_TRACKS.filter((track) => !track.disabled);
export const MUSIC_TRACK_IDS = PLAYABLE_TRACKS.map((track) => track.id);

/** A playable track by id (never a disabled one). */
export function findTrack(id: string | null | undefined) {
  return PLAYABLE_TRACKS.find((track) => track.id === id);
}

/**
 * The gallery playlist: these tracks in this order, then from the start
 * again. Chosen as "Gallery playlist" in Settings → Sound.
 */
export const PLAYLIST_ID = "playlist";
export const GALLERY_PLAYLIST = {
  id: PLAYLIST_ID,
  title: "Gallery playlist",
  trackIds: ["satie", "debussy", "drone"],
} as const;

/** Every music choice a visitor can store (tracks, the playlist; "none" is separate). */
export const MUSIC_CHOICE_IDS = [...MUSIC_TRACK_IDS, PLAYLIST_ID];

/**
 * What a stored choice plays: nothing, one track on repeat, or the playlist's
 * tracks in order (disabled tracks left out).
 */
export function resolveMusic(choice: string | null | undefined): {
  kind: "none" | "track" | "playlist";
  tracks: readonly MusicTrack[];
} {
  if (choice === PLAYLIST_ID) {
    const tracks = GALLERY_PLAYLIST.trackIds
      .map((id) => findTrack(id))
      .filter((track): track is MusicTrack => Boolean(track));
    return { kind: tracks.length ? "playlist" : "none", tracks };
  }
  const track = findTrack(choice);
  return track ? { kind: "track", tracks: [track] } : { kind: "none", tracks: [] };
}
