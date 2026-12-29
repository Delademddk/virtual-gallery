// The gallery playlist (Settings → Sound): starts only after the visitor
// enters, plays Gymnopédie No. 1 → Première Arabesque → Evolving Drone and
// repeats, Previous / Play-Pause / Next, credits, ducking under a guide,
// pausing for Mansa Musa (its own music) and carrying on from the same place,
// one player only (also after leaving and coming back), a track that can't
// load is skipped without endless retries, and the choice and volume are
// remembered. Run against a running build:
//   BASE_URL=http://localhost:3000 [MOBILE=1] node tests/browser/playlist.browser.mjs
import { writeFileSync } from "node:fs";
import { launch, suite } from "./cdp.mjs";

const { base, mobile, output, check, finish } = suite("playlist");
const b = await launch();
let aborted = null;
const musicRequests = [];

// Every <audio> the page creates with `new Audio()` (the mixer's music
// element) is recorded, so the test can see duplicates and fast-forward.
const RECORD_AUDIO = `
  try { sessionStorage.setItem("azania:gallery-guide:v1", "seen"); } catch {}
  (() => {
    const Native = window.Audio;
    window.__audios = [];
    function Recorded(...args) { const element = new Native(...args); window.__audios.push(element); return element; }
    Recorded.prototype = Native.prototype;
    window.Audio = Recorded;
  })();
`;
const music = `(window.__audios || []).filter((a) => /\\/audio\\/music\\//.test(a.src))`;
const current = `(() => { const list = ${music}; return list[list.length - 1] ?? null; })()`;
const track = `(${current}?.src ?? '').replace(/^.*\\/audio\\/music\\//, '').replace(/\\?.*/, '')`;
const level = `document.querySelector('main.gallery-page')?.dataset.music`;
const nowPlaying = `document.querySelector('.gallery-now-playing')?.innerText ?? ''`;
const button = (re) =>
  `[...document.querySelectorAll('button, a')].find(x => (${re}.test(x.textContent.trim()) || ${re}.test(x.getAttribute('aria-label') ?? '')) && x.getClientRects().length > 0 && !x.closest('[inert]'))`;

const tap = async (expr) => {
  const p = await b.eval(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  if (!p) throw new Error("not found: " + expr);
  if (mobile) {
    await b.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: p[0], y: p[1] }] });
    await b.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else await b.click(p[0], p[1]);
  await b.sleep(300);
};
const playingTrack = (name, timeout = 10000) =>
  b.waitFor(`${track} === '${name}' && !${current}.paused && ${current}.currentTime > 0.2`, timeout).then(() => true, () => false);
const levelIs = (value, timeout = 4000) => b.waitFor(`${level} === '${value}'`, timeout).then(() => true, () => false);
/** Jump the current track to just before its end, to test what follows. */
const nearEnd = () => b.eval(`(async () => { const a = ${current}; if (!a.duration || !isFinite(a.duration)) await new Promise((r) => a.addEventListener('loadedmetadata', r, { once: true })); a.currentTime = a.duration - 0.8; })()`);
const playingCount = `${music}.filter((a) => !a.paused).length`;

async function enter() {
  await b.waitFor(`!!${button("/^Start exploring$/")}`, 180000, 1000);
  await b.waitFor(`${button("/^Start exploring$/")}?.disabled === false`, 180000, 500);
  // Desktop: drag-to-look, so the toolbar stays usable without Escape.
  await tap(mobile ? button("/^Start exploring$/") : button("/^Use drag-to-look$/"));
  await b.sleep(1200);
}
async function openSound() {
  if (await b.eval(`!!${button("/^Settings$/")}`)) await tap(button("/^Settings$/"));
  else {
    await tap(`document.querySelector('[data-guide="pause"]')`);
    if (!(await b.eval(`!!document.querySelector('.gallery-settings')`))) await tap(button("/^Settings: sound, view, offline$/"));
  }
  await b.waitFor(`!!document.querySelector('.gallery-settings input[value="playlist"]')`, 8000);
}
async function closeSettings() {
  await tap(button("/^Done$/"));
  await b.sleep(400);
}

try {
  await b.send("Page.addScriptToEvaluateOnNewDocument", { source: RECORD_AUDIO });
  await b.send("Network.enable");
  b.on((m) => {
    if (m.method === "Network.requestWillBeSent" && /\/audio\/music\//.test(m.params.request.url)) musicRequests.push(m.params.request.url);
  });
  if (mobile) await b.viewport(390, 844, 3, true);
  else await b.viewport(1440, 900, 1);
  // A new visitor: nothing saved, so the gallery playlist is the default.
  await b.goto(base + "/gallery");
  check("new visitor: no saved music choice", (await b.eval(`localStorage.getItem("azania:gallery-preferences:v1")`)) === null);
  await b.waitFor(`!!${button("/^Start exploring$/")}`, 180000, 1000);
  await b.sleep(1500);
  check("nothing plays or downloads before entering the gallery", musicRequests.length === 0 && (await b.eval(`${music}.length`)) === 0 && (await b.eval(level)) === "off", `${musicRequests.length} music requests`);

  await enter();
  check("new visitor: after entering, the default playlist starts with Satie", await playingTrack("satie-gymnopedie-no-1.m4a"), await b.eval(track));
  check("playlist mode: the track itself doesn't loop", (await b.eval(`${current}.loop`)) === false);
  check("tracks load on demand: only the first was requested", musicRequests.every((u) => /satie/.test(u)), musicRequests.map((u) => u.replace(/^.*music\//, "")).join(", "));

  await openSound();
  check("Settings shows the playlist as chosen", await b.eval(`document.querySelector('.gallery-settings input[value="playlist"]').checked`));
  check("individual tracks and No music still offered", await b.eval(`['satie', 'debussy', 'drone', 'hush', 'none'].every((id) => !!document.querySelector('.gallery-settings input[name="music-track"][value="' + id + '"]'))`));
  const first = await b.eval(nowPlaying);
  check("now playing: title, performer and licence", /Now playing · 1 of 3/i.test(first) && /Gymnopédie No\. 1/i.test(first) && /Robin Alciatore/.test(first) && /public domain/i.test(first), first.replace(/\n/g, " / "));
  await b.shot(`${output}/1-now-playing.jpg`);

  // The track ends: on to the next, then the next, then round again.
  await nearEnd();
  check("when it ends, Première Arabesque follows", await playingTrack("debussy-arabesque-no-1.m4a"), await b.eval(track));
  const second = await b.eval(nowPlaying);
  check("now playing updates: Patrizia Prati, CC BY-SA 4.0 with a licence link", /2 of 3/i.test(second) && /Première Arabesque/i.test(second) && /Patrizia Prati/.test(second) && /CC BY-SA 4\.0/.test(second) && (await b.eval(`!!document.querySelector('.gallery-now-playing a[href*="creativecommons.org/licenses/by-sa/4.0"]')`)), second.replace(/\n/g, " / "));
  await nearEnd();
  check("then Evolving Drone", await playingTrack("evolving-drone.mp3"), await b.eval(track));
  await nearEnd();
  check("after the last track, the playlist starts again", await playingTrack("satie-gymnopedie-no-1.m4a"), await b.eval(track));
  check("one music player, never two at once", (await b.eval(`${music}.length`)) === 1 && (await b.eval(playingCount)) <= 1, `${await b.eval(`${music}.length`)} elements`);

  // Previous / Next.
  await tap(button("/^Previous track$/"));
  check("Previous: back to Evolving Drone (wraps round)", await playingTrack("evolving-drone.mp3"), await b.eval(track));
  await tap(button("/^Next track$/"));
  check("Next: Gymnopédie No. 1", await playingTrack("satie-gymnopedie-no-1.m4a"), await b.eval(track));
  await tap(button("/^Next track$/"));
  check("Next: Première Arabesque", await playingTrack("debussy-arabesque-no-1.m4a"), await b.eval(track));

  // Pause keeps the place; Play carries on from it.
  await b.eval(`${current}.currentTime = 40`);
  await b.sleep(500);
  await tap(button("/^Pause music$/"));
  check("Pause: the music stops", await levelIs("off") && (await b.waitFor(`${current}.paused`, 3000).then(() => true, () => false)));
  const pausedAt = await b.eval(`${current}.currentTime`);
  check("now playing says Paused", /^paused/i.test(await b.eval(nowPlaying)));
  await b.sleep(800);
  await tap(button("/^Play music$/"));
  check("Play: carries on from the same place", await levelIs("full") && (await b.eval(`Math.abs(${current}.currentTime - ${pausedAt}) < 2`)) && (await b.eval(track)) === "debussy-arabesque-no-1.m4a", `${pausedAt.toFixed(1)} s`);

  // Volume and the choice are remembered.
  await b.eval(`(() => { const input = document.querySelector('#settings-sound input[type="range"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(input, '35'); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await b.sleep(300);
  const stored = await b.eval(`JSON.parse(localStorage.getItem("azania:gallery-preferences:v1"))`);
  check("choice and volume saved for the next visit", stored.musicTrack === "playlist" && Math.abs(stored.musicVolume - 0.35) < 0.011, JSON.stringify({ musicTrack: stored.musicTrack, musicVolume: stored.musicVolume }));
  await closeSettings();

  // An ordinary guide: the playlist carries on quietly underneath.
  await tap(`document.querySelector('[aria-label="Browse exhibits"]')`);
  await b.waitFor(`!!document.querySelector('dialog[open] #exhibit-title')`, 10000);
  const goTo = async (title) => {
    for (const dir of ["/^Previous ·/", "/^Next ·/"]) {
      for (let i = 0; i < 40; i++) {
        if ((await b.eval(`document.querySelector('dialog[open] #exhibit-title').textContent.trim()`)) === title) return;
        if (!(await b.eval(`!!${button(dir)}`))) break;
        await b.eval(`${button(dir)}.click()`);
        await b.sleep(120);
      }
    }
    throw new Error("could not reach " + title);
  };
  const guideAudio = `document.querySelector('dialog[open] .exhibit-audio audio')`;
  const guidePlay = `document.querySelector('dialog[open] .exhibit-audio__play')`;
  await goTo("Nelson Mandela");
  await tap(guidePlay);
  await b.waitFor(`!${guideAudio}.paused && ${guideAudio}.currentTime > 0.3`, 15000);
  check("under a guide the playlist is quiet, not stopped", await levelIs("ducked") && !(await b.eval(`${current}.paused`)));
  check("guide says the playlist plays underneath", await b.eval(`/gallery playlist plays quietly underneath/.test(document.querySelector('dialog[open]').innerText)`));
  await tap(guidePlay);
  check("guide paused: the playlist comes back up", await levelIs("full"));

  // Mansa Musa has its own music: the playlist pauses and resumes in place.
  await goTo("Mansa Musa");
  await b.eval(`${current}.currentTime = 60`);
  await b.sleep(600);
  const trackBefore = await b.eval(track);
  await tap(guidePlay);
  await b.waitFor(`!${guideAudio}.paused && ${guideAudio}.currentTime > 0.3`, 15000);
  check("Mansa Musa: playlist paused, no double music", await levelIs("off") && (await b.waitFor(`${current}.paused`, 3000).then(() => true, () => false)) && (await b.eval(playingCount)) === 0);
  const heldAt = await b.eval(`${current}.currentTime`);
  await b.sleep(2500);
  await tap(guidePlay);
  await b.sleep(400);
  check("after Mansa Musa: the same track carries on from the same place",
    await levelIs("full") && (await b.eval(track)) === trackBefore && (await b.eval(`Math.abs(${current}.currentTime - ${heldAt}) < 2.5`)) && heldAt > 55,
    `${trackBefore} at ${heldAt.toFixed(1)} s → ${(await b.eval(`${current}.currentTime`)).toFixed(1)} s`);
  await tap(`document.querySelector('dialog[open] .exhibit-close')`);
  await b.sleep(500);

  // A track that can't load: skipped once, not retried again and again.
  await openSound();
  // Currently on Première Arabesque: block it (and the cache), step away and
  // back, so the player really asks for it again and gets an error.
  await b.send("Network.setCacheDisabled", { cacheDisabled: true });
  await b.send("Network.setBlockedURLs", { urls: ["*debussy-arabesque*"] });
  await tap(button("/^Next track$/"));
  await playingTrack("evolving-drone.mp3");
  const before = musicRequests.filter((u) => /debussy/.test(u)).length;
  await tap(button("/^Previous track$/"));
  check("a track that can't load is skipped to the next", await playingTrack("evolving-drone.mp3", 10000), await b.eval(track));
  check("Settings says it couldn't be loaded", await b.eval(`/couldn’t be loaded, so it is skipped/.test(document.querySelector('.gallery-settings').innerText)`));
  await nearEnd();
  check("the playlist then skips it when it comes round", await playingTrack("satie-gymnopedie-no-1.m4a"), await b.eval(track));
  await nearEnd();
  check("…straight on to Evolving Drone", await playingTrack("evolving-drone.mp3"), await b.eval(track));
  await b.sleep(3000);
  const after = musicRequests.filter((u) => /debussy/.test(u)).length;
  check("no endless retries of the failed track", after - before <= 2, `${after - before} requests`);
  await b.send("Network.setCacheDisabled", { cacheDisabled: false });
  await b.send("Network.setBlockedURLs", { urls: [] });
  await closeSettings();

  // Leave the gallery and come back: still one player.
  await b.goto(base + "/");
  await b.sleep(800);
  await b.goto(base + "/gallery");
  await enter();
  check("back in the gallery: the playlist plays again, one player", await b.waitFor(`${playingCount} === 1`, 10000).then(() => true, () => false));
  await b.sleep(1500);
  check("still one player a moment later", (await b.eval(playingCount)) === 1);
  check("volume remembered across visits", await b.eval(`JSON.parse(localStorage.getItem("azania:gallery-preferences:v1")).musicVolume`) === 0.35);

  // A returning visitor's saved choice wins over the default.
  const visitWith = async (saved) => {
    await b.goto(base + "/gallery");
    await b.eval(`localStorage.setItem("azania:gallery-preferences:v1", ${JSON.stringify(JSON.stringify(saved))})`);
    await b.goto(base + "/gallery");
    musicRequests.length = 0;
    await enter();
    await b.sleep(2500);
  };
  await visitWith({ musicTrack: "none" });
  check("saved “No music” is kept: nothing plays or downloads", (await b.eval(level)) === "off" && musicRequests.length === 0, `${await b.eval(level)}, ${musicRequests.length} requests`);
  await openSound();
  check("saved “No music” still chosen in Settings", await b.eval(`document.querySelector('.gallery-settings input[value="none"]').checked`));
  await closeSettings();
  await visitWith({ musicTrack: "playlist", musicMuted: true });
  check("saved mute is kept: the playlist stays silent", (await b.eval(level)) === "off" && (await b.eval(playingCount)) === 0);
  check("the Sound button offers to turn music on", await b.eval(`!!document.querySelector('[aria-label="Turn music on"]')`));

  const errors = b.logs.filter((l) => /\[error\]|exception/i.test(l) && !/ERR_BLOCKED_BY_CLIENT|net::/i.test(l));
  check("no console errors", errors.length === 0, errors.slice(0, 3).join(" | "));
} catch (error) {
  aborted = error;
  console.log("ABORTED:", error.message);
  await b.shot(`${output}/abort.jpg`).catch(() => {});
} finally {
  writeFileSync(`${output}/music-requests.txt`, musicRequests.join("\n"));
  await b.close();
}
finish(aborted);
