// Music, narration and preferences: the rules behind Settings → Sound.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import {
  combineNarration,
  DUCK_FACTOR,
  musicMix,
  stepQueue,
} from "../src/lib/audioMix.ts";
import {
  findTrack,
  GALLERY_PLAYLIST,
  MUSIC_CHOICE_IDS,
  MUSIC_TRACK_IDS,
  MUSIC_TRACKS,
  PLAYLIST_ID,
  resolveMusic,
} from "../src/data/music.ts";
import {
  clampFov,
  createPreferenceStore,
  DEFAULT_PREFERENCES,
  FOV_RANGE,
  parsePreferences,
  swayAllowed,
} from "../src/lib/galleryPreferences.ts";

const base = {
  unlocked: true,
  wanted: true,
  hasTrack: true,
  volume: 0.6,
  muted: false,
  trackGain: 1,
  narration: "none",
  background: "music",
};

test("music never starts before the visitor has interacted", () => {
  assert.deepEqual(musicMix({ ...base, unlocked: false }), { gain: 0, play: false });
});

test("music plays at the chosen level while exploring, and stops on the paused controls", () => {
  assert.deepEqual(musicMix(base), { gain: 0.6, play: true });
  assert.equal(musicMix({ ...base, trackGain: 0.5 }).gain, 0.3);
  assert.deepEqual(musicMix({ ...base, wanted: false }), { gain: 0, play: false });
});

test("mute, zero volume and No music are silent", () => {
  assert.equal(musicMix({ ...base, muted: true }).play, false);
  assert.equal(musicMix({ ...base, volume: 0 }).play, false);
  assert.equal(musicMix({ ...base, hasTrack: false }).play, false);
});

test("speech ducks the music to a quiet bed, and the level returns afterwards", () => {
  const before = musicMix(base);
  const during = musicMix({ ...base, narration: "speech" });
  assert.equal(during.play, true);
  assert.ok(Math.abs(during.gain - before.gain * DUCK_FACTOR) < 1e-9);
  assert.ok(during.gain < before.gain / 4, "ducked by at least 12 dB");
  assert.deepEqual(musicMix({ ...base, narration: "none" }), before);
});

test("the quiet bed also plays under a guide started from a paused gallery", () => {
  assert.equal(musicMix({ ...base, wanted: false, narration: "speech" }).play, true);
});

test("a recording with its own music bed (Mansa Musa) is never played over other music", () => {
  assert.deepEqual(musicMix({ ...base, narration: "speech-with-music-bed" }), { gain: 0, play: false });
  assert.deepEqual(
    combineNarration(["speech", "speech-with-music-bed"]),
    "speech-with-music-bed",
  );
});

test("narration only stops the music while a guide plays", () => {
  assert.equal(musicMix({ ...base, background: "narration-only", narration: "speech" }).play, false);
  assert.equal(musicMix({ ...base, background: "narration-only" }).play, true);
});

test("the Mansa Musa guide is flagged as having its own music", async () => {
  // exhibits.ts uses the @/ alias, so check the source rule directly.
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../src/data/exhibits.ts", import.meta.url), "utf8");
  assert.match(source, /narration-with-music\/\$\{file\}\.m4a`\),[\s\S]{0,120}musicBed: true/);
});

test("every music track exists, is credited and states its licence honestly", () => {
  assert.ok(MUSIC_TRACKS.length >= 3, "several tracks to choose from");
  const ids = new Set();
  for (const track of MUSIC_TRACKS) {
    assert.ok(!ids.has(track.id), `unique id ${track.id}`);
    ids.add(track.id);
    const file = new URL(`../public${track.path}`, import.meta.url);
    assert.ok(existsSync(file), `${track.path} exists`);
    assert.equal(statSync(file).size, track.bytes, `${track.id}: recorded size matches the file`);
    assert.ok(track.credit.length > 10, `${track.id} has a credit`);
    assert.ok(track.licence.length > 5, `${track.id} states a licence`);
    assert.ok(track.gain > 0 && track.gain <= 1, `${track.id} gain`);
    // Generic tracks are never described as culturally authentic.
    assert.doesNotMatch(`${track.title} ${track.description}`, /authentic|traditional/i);
    if (/to be confirmed/i.test(track.licence)) assert.equal(track.licencePending, true);
    // An unconfirmed licence means the track can't be used at all.
    if (track.licencePending) {
      assert.ok(track.disabled, `${track.id}: unconfirmed licence, so disabled`);
      assert.equal(findTrack(track.id), undefined, `${track.id}: never playable`);
      assert.ok(!MUSIC_TRACK_IDS.includes(track.id), `${track.id}: not offered or downloaded`);
    }
  }
  const fallback = resolveMusic(DEFAULT_PREFERENCES.musicTrack);
  assert.ok(fallback.tracks.length, "the default music exists and is playable");
  assert.ok(fallback.tracks.every((track) => !track.licencePending && !track.disabled), "the default music is approved");
  assert.ok(MUSIC_TRACK_IDS.length >= 2, "more than one approved track to choose from");
});

test("a visitor who had chosen a now-disabled track gets the approved default", () => {
  const disabled = MUSIC_TRACKS.find((track) => track.disabled);
  assert.ok(disabled);
  const parsed = parsePreferences(JSON.stringify({ musicTrack: disabled.id }), MUSIC_TRACK_IDS);
  assert.equal(parsed.musicTrack, DEFAULT_PREFERENCES.musicTrack);
});

test("preferences: defaults, clamping and corrupt storage", () => {
  assert.deepEqual(parsePreferences(null), DEFAULT_PREFERENCES);
  assert.deepEqual(parsePreferences("{not json"), DEFAULT_PREFERENCES);
  assert.equal(clampFov(10), FOV_RANGE.min);
  assert.equal(clampFov(500), FOV_RANGE.max);
  assert.equal(clampFov("abc"), FOV_RANGE.default);
  const parsed = parsePreferences(
    JSON.stringify({ fov: 80.4, musicVolume: 3, musicTrack: "gone", walkSway: "yes", narrationBackground: "narration-only" }),
    ["roaming", "drone"],
  );
  assert.equal(parsed.fov, 80);
  assert.equal(parsed.musicVolume, 1);
  assert.equal(parsed.musicTrack, DEFAULT_PREFERENCES.musicTrack, "an unknown track falls back to the default");
  assert.equal(parsed.walkSway, false, "only real booleans are accepted");
  assert.equal(parsed.narrationBackground, "narration-only");
  assert.equal(parsePreferences({ musicTrack: "none" }, ["roaming"]).musicTrack, "none");
});

test("sway and footsteps are opt-in, and sway is off for a stable camera or reduced motion", () => {
  assert.equal(DEFAULT_PREFERENCES.walkSway, false);
  assert.equal(DEFAULT_PREFERENCES.footsteps, false);
  const on = { ...DEFAULT_PREFERENCES, walkSway: true };
  assert.equal(swayAllowed(on, false), true);
  assert.equal(swayAllowed(on, true), false);
  assert.equal(swayAllowed({ ...on, stableCamera: true }, false), false);
});

test("preferences persist across visits and survive unavailable storage", () => {
  const backing = new Map();
  const storage = { getItem: (k) => backing.get(k) ?? null, setItem: (k, v) => backing.set(k, v) };
  const first = createPreferenceStore({ storage: () => storage });
  let calls = 0;
  first.subscribe(() => calls++);
  first.update({ fov: 72, musicMuted: true });
  assert.equal(calls, 1);
  const nextVisit = createPreferenceStore({ storage: () => storage });
  assert.equal(nextVisit.get().fov, 72);
  assert.equal(nextVisit.get().musicMuted, true);
  const broken = createPreferenceStore({
    storage: () => ({
      getItem() {
        throw new Error("denied");
      },
      setItem() {
        throw new Error("denied");
      },
    }),
  });
  broken.update({ fov: 55 });
  assert.equal(broken.get().fov, 55, "kept for this visit");
});

// ---------- Gallery playlist ----------

test("the gallery playlist: Gymnopédie No. 1, Première Arabesque, Evolving Drone", () => {
  const { kind, tracks } = resolveMusic(PLAYLIST_ID);
  assert.equal(kind, "playlist");
  assert.deepEqual(
    tracks.map((track) => track.path),
    [
      "/audio/music/satie-gymnopedie-no-1.m4a",
      "/audio/music/debussy-arabesque-no-1.m4a",
      "/audio/music/evolving-drone.mp3",
    ],
  );
  for (const track of tracks) {
    assert.ok(!track.disabled && !track.licencePending, `${track.id}: approved`);
    assert.ok(track.credit && track.licence && track.sourceUrl, `${track.id}: credit, licence and source`);
    assert.ok(existsSync(new URL(`../public${track.path}`, import.meta.url)), `${track.id}: file exists`);
  }
  // CC BY-SA needs a credit, a link to the licence and a note of changes.
  const debussy = tracks[1];
  assert.match(debussy.licence, /CC BY-SA 4\.0/);
  assert.match(debussy.licenceUrl, /creativecommons\.org\/licenses\/by-sa\/4\.0/);
  assert.match(debussy.credit, /Patrizia Prati/);
  assert.match(debussy.credit, /Converted/i, "says what was changed");
  assert.match(tracks[0].credit, /Robin Alciatore/);
  assert.match(tracks[0].licence, /public domain/i);
});

test("music choices resolve to what plays", () => {
  assert.deepEqual(resolveMusic("none"), { kind: "none", tracks: [] });
  assert.equal(resolveMusic("drone").kind, "track");
  assert.equal(resolveMusic("drone").tracks.length, 1);
  assert.equal(resolveMusic("roaming").kind, "none", "a disabled track never plays");
  assert.ok(GALLERY_PLAYLIST.trackIds.every((id) => MUSIC_TRACK_IDS.includes(id)), "playlist tracks all approved");
});

test("the playlist choice is remembered across visits; unknown choices fall back", () => {
  let saved = null;
  const storage = { getItem: () => saved, setItem: (_key, value) => (saved = value) };
  const store = createPreferenceStore({ storage: () => storage, knownTracks: MUSIC_CHOICE_IDS });
  store.update({ musicTrack: PLAYLIST_ID, musicVolume: 0.35, musicMuted: true });
  const next = createPreferenceStore({ storage: () => storage, knownTracks: MUSIC_CHOICE_IDS });
  assert.equal(next.get().musicTrack, PLAYLIST_ID);
  assert.equal(next.get().musicVolume, 0.35);
  assert.equal(next.get().musicMuted, true);
  assert.equal(parsePreferences({ musicTrack: "gone" }, MUSIC_CHOICE_IDS).musicTrack, DEFAULT_PREFERENCES.musicTrack);
});

test("playlist order: on to the next, round to the start, skipping failed tracks", () => {
  assert.equal(stepQueue(3, 0, 1), 1);
  assert.equal(stepQueue(3, 2, 1), 0, "after the last, the first again");
  assert.equal(stepQueue(3, 0, -1), 2, "Previous from the first goes to the last");
  const failed = new Set([1]);
  assert.equal(stepQueue(3, 0, 1, (i) => failed.has(i)), 2, "a failed track is skipped");
  assert.equal(stepQueue(3, 2, -1, (i) => failed.has(i)), 0);
  assert.equal(stepQueue(3, 0, 1, () => true), -1, "everything failed: nothing to play (no retry loop)");
  assert.equal(stepQueue(1, 0, 1), 0, "a single track comes round to itself");
  assert.equal(stepQueue(0, 0, 1), -1);
});

test("Mansa Musa's own music silences the playlist; ordinary speech only ducks it", () => {
  const playlist = { ...base, trackGain: 1 };
  assert.deepEqual(musicMix({ ...playlist, narration: "speech-with-music-bed" }), { gain: 0, play: false });
  assert.equal(musicMix({ ...playlist, narration: "speech" }).play, true);
});

test("new visitors get the gallery playlist, starting with Satie", () => {
  assert.equal(DEFAULT_PREFERENCES.musicTrack, PLAYLIST_ID);
  assert.equal(DEFAULT_PREFERENCES.musicMuted, false);
  const fresh = createPreferenceStore({ storage: () => ({ getItem: () => null, setItem() {} }), knownTracks: MUSIC_CHOICE_IDS });
  const music = resolveMusic(fresh.get().musicTrack);
  assert.equal(music.kind, "playlist");
  assert.deepEqual(music.tracks.map((track) => track.id), ["satie", "debussy", "drone"]);
});

test("a visitor's saved choice is kept: No music, a single track, mute", () => {
  const stored = (value) =>
    createPreferenceStore({ storage: () => ({ getItem: () => JSON.stringify(value), setItem() {} }), knownTracks: MUSIC_CHOICE_IDS }).get();
  assert.equal(stored({ musicTrack: "none" }).musicTrack, "none");
  assert.equal(stored({ musicTrack: "drone" }).musicTrack, "drone");
  assert.equal(stored({ musicTrack: "satie", musicMuted: true }).musicMuted, true);
  // Only something unusable (a removed or disabled track) gets the default.
  assert.equal(stored({ musicTrack: "roaming" }).musicTrack, PLAYLIST_ID);
});
