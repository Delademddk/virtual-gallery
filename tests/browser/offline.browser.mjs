// Offline access, end to end: refuse when storage is too small, download with
// real progress, stop and retry, then quit Chrome, cut every network
// connection, open the app again and use the gallery (room, paintings, texts,
// an audio guide). Run against a production build (the offline manifest is
// written by `npm run build`):
//   BASE_URL=http://localhost:3000 [MOBILE=1] node tests/browser/offline.browser.mjs
// Against a build that uses the hosted model this also proves the external
// model is saved.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch, suite } from "./cdp.mjs";

const { base, mobile, output, check, skip, finish } = suite("offline");
const profile = mkdtempSync(join(tmpdir(), "azania-offline-profile-"));
const origin = new URL(base).origin;
// No connection at all: every request (localhost included) goes to a proxy
// that isn't there. DevTools still works; it doesn't use the proxy.
const NO_NETWORK = ["--proxy-server=http://127.0.0.1:9", "--proxy-bypass-list=<-loopback>"];

const button = (re) =>
  `[...document.querySelectorAll('button, a')].find(x => (${re}.test(x.textContent.trim()) || ${re}.test(x.getAttribute('aria-label') ?? '')) && x.getClientRects().length > 0 && !x.closest('[inert]'))`;
const offlineText = `document.querySelector('#settings-offline')?.innerText ?? ''`;

async function open(b) {
  await b.viewport(mobile ? 390 : 1280, mobile ? 844 : 800, mobile ? 3 : 1, mobile);
  const tap = async (expr) => {
    const p = await b.eval(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    if (!p) throw new Error("not found: " + expr);
    if (mobile) {
      await b.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: p[0], y: p[1] }] });
      await b.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else await b.click(p[0], p[1]);
    await b.sleep(400);
  };
  return tap;
}

let aborted = null;
// Never hang a CI run: give up after 9 minutes.
setTimeout(() => {
  console.log("ABORTED: offline suite timed out");
  process.exit(1);
}, 9 * 60 * 1000).unref();
let b = await launch({ profile });
try {
  const tap = await open(b);
  await b.goto(base + "/gallery");
  await b.eval(`sessionStorage.setItem("azania:gallery-guide:v1", "seen")`);
  // The visitor chose the gallery playlist (remembered from an earlier visit).
  await b.eval(`localStorage.setItem("azania:gallery-preferences:v1", JSON.stringify({ musicTrack: "playlist" }))`);
  await b.goto(base + "/gallery");
  await b.waitFor(`!!${button("/Download for offline use/")}`, 120000, 500);
  await tap(button("/Download for offline use/"));
  await b.waitFor(`/Download gallery for offline use \\(\\d+ MB\\)/.test(${offlineText})`, 30000);
  const sizeText = await b.eval(`(${offlineText}).match(/Download gallery for offline use \\((\\d+) MB\\)/)[1]`);
  check("download size shown before downloading", Number(sizeText) > 5, `${sizeText} MB`);
  const musicLine = await b.eval(`(${offlineText}).match(/The gallery playlist: all 3 tracks \\(([\\d.]+) MB\\)/)?.[1] ?? null`);
  // Gymnopédie 3.0 + Arabesque 4.8 + Evolving Drone 1.8 MB.
  check("playlist chosen: all three tracks in the download size", musicLine !== null && Number(musicLine) > 9 && Number(musicLine) < 10.5, `${musicLine} MB`);
  check("first visit needs internet is explained", await b.eval(`/first visit always\\s+needs internet/i.test(${offlineText})`));
  check("not marked available before downloading", await b.eval(`!/Available offline/.test(${offlineText})`));

  // Too little storage: refused up front, with the numbers.
  await b.send("Storage.overrideQuotaForOrigin", { origin, quotaSize: 4 * 1024 * 1024 });
  // Chrome doesn't always apply a test quota: check that it did first.
  const quota = await b.eval(`navigator.storage.estimate().then(e => e.quota)`);
  if (quota > 5 * 1024 * 1024) {
    skip("not enough storage: clear message", `Chrome ignored the 4 MB test quota (reports ${Math.round(quota / 1e6)} MB)`);
  } else {
    await tap(button("/^Download gallery for offline use/"));
    await b.waitFor(`!!document.querySelector('#settings-offline [role="alert"]')`, 20000).catch(() => {});
    const quotaMessage = await b.eval(`document.querySelector('#settings-offline [role="alert"]')?.textContent ?? ''`);
    // Refused either before downloading (with the MB needed) or the moment the
    // browser's limit is reached; both explain what to do.
    check("not enough storage: clear message", /space|storage/i.test(quotaMessage) && /try again/i.test(quotaMessage), quotaMessage.slice(0, 160));
    if (await b.eval(`!!${button("/^Stop download$/")}`)) await tap(button("/^Stop download$/"));
    check("not enough storage: not available offline", await b.eval(`!/Available offline/.test(${offlineText})`));
  }
  await b.send("Storage.overrideQuotaForOrigin", { origin });

  // Start, watch progress, stop part-way.
  await b.eval(`window.__okWhileBusy = false; new MutationObserver(() => { const t = ${offlineText}; if (/Available offline/.test(t) && document.querySelector('#settings-offline [role="progressbar"]')) window.__okWhileBusy = true; }).observe(document.body, { subtree: true, childList: true, characterData: true })`);
  // Slow the network so there is time to stop part-way.
  await b.send("Network.enable");
  await b.send("Network.emulateNetworkConditions", { offline: false, latency: 20, downloadThroughput: 1024 * 1024, uploadThroughput: 1024 * 1024 });
  await tap(button("/Download gallery for offline use|Retry download/"));
  await b.waitFor(`!!document.querySelector('#settings-offline [role="progressbar"]')`, 10000);
  const samples = [];
  for (let i = 0; i < 20; i++) {
    const v = await b.eval(`Number(document.querySelector('#settings-offline [role="progressbar"]')?.getAttribute('aria-valuenow') ?? -1)`);
    samples.push(v);
    if (v >= 15) break;
    await b.sleep(500);
  }
  check("real progress shown while downloading", samples.some((v) => v > 0) && samples.every((v, i) => i === 0 || v >= samples[i - 1] || v === -1), samples.join(","));
  check("progress text gives MB and file counts", await b.eval(`/Saved [\\d.]+ MB of [\\d.]+ MB \\(\\d+ of \\d+ files\\)/.test(${offlineText}) || /Checking/.test(${offlineText})`));
  // Pressed directly: the progress text reflows while downloading, which can
  // move the button under a coordinate tap.
  await b.eval(`${button("/^Stop download$/")}.click()`);
  // Wait for the status to settle (the notice moves the buttons down).
  await b.waitFor(`/didn’t finish/.test(${offlineText}) && /Retry download/.test(${offlineText})`, 15000).catch(() => {});
  await b.sleep(500);
  check("stopping leaves a partial copy that is not available", await b.eval(`/Retry download/.test(${offlineText}) && !/Available offline/.test(${offlineText})`), (await b.eval(offlineText)).slice(0, 200));
  await b.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

  // Retry finishes it.
  // Pressed directly too: the stop notices appear one after the other and
  // move the button.
  await b.eval(`${button("/^Retry download/")}.click()`);
  await b.waitFor(`/Available offline/.test(${offlineText})`, 8 * 60 * 1000, 1000);
  check("Retry completes: Available offline", true);
  check("Available offline never shown while still downloading", !(await b.eval(`window.__okWhileBusy`)));
  const caches = await b.eval(`(async () => { const names = await caches.keys(); const out = {}; for (const n of names) out[n] = (await (await caches.open(n)).keys()).length; return out; })()`);
  check("one complete copy, index written", Object.keys(caches).some((n) => /^azania-offline-[0-9a-f]+/.test(n)) && caches["azania-offline-index"] === 1, JSON.stringify(caches));
  const model = await b.eval(`(async () => { for (const n of await caches.keys()) { if (!/^azania-offline-[0-9a-f]/.test(n)) continue; for (const r of await (await caches.open(n)).keys()) if (/\\.glb/.test(r.url)) return r.url; } return null; })()`);
  check("the 3D model is saved", Boolean(model), model ?? "");
  if (model && !model.startsWith(origin)) check("externally hosted model saved (CORS allows it)", true, new URL(model).host);
  check("service worker controls the page", await b.eval(`navigator.serviceWorker.ready.then(() => true)`));
  await b.shot(`${output}/1-available.jpg`);
  await b.close();

  // ---------- Quit, cut the network, open again ----------
  b = await launch({ profile, extra: NO_NETWORK });
  const tap2 = await open(b);
  // Record the mixer's music element, to follow the playlist offline.
  await b.send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { const Native = window.Audio; window.__audios = []; function Recorded(...a) { const e = new Native(...a); window.__audios.push(e); return e; } Recorded.prototype = Native.prototype; window.Audio = Recorded; })();` });
  const reachable = await b.eval(`fetch('https://example.com', { mode: 'no-cors' }).then(() => true, () => false)`);
  check("network really is cut", reachable === false);
  await b.goto(base + "/gallery");
  await b.waitFor(`!!${button("/^Start exploring$/")}`, 60000, 500);
  check("offline: the gallery page opens", true);
  await b.eval(`sessionStorage.setItem("azania:gallery-guide:v1", "seen")`);
  await b.waitFor(`${button("/^Start exploring$/")}?.disabled === false`, 120000, 500).then(
    () => check("offline: the 3D gallery loads from the saved copy", true),
    () => check("offline: the 3D gallery loads from the saved copy", false, "Start exploring stayed disabled"),
  );
  await tap2(button("/^Start exploring$/"));
  if (!mobile) {
    // Leave mouse-look for drag-to-look, so the toolbar can be clicked.
    await b.eval(`document.exitPointerLock?.()`);
    await b.sleep(400);
    if (!(await b.eval(`!!document.querySelector('.gallery-controls')`))) await tap2(`document.querySelector('[data-guide="pause"]')`);
    await b.waitFor(`!!document.querySelector('.gallery-controls')`, 5000);
    // Already in drag-to-look if the browser refused the mouse.
    if (await b.eval(`!!${button("/^Use drag-to-look$/")}`)) await tap2(button("/^Use drag-to-look$/"));
    await tap2(button("/^Resume exploring$/"));
  }
  await b.sleep(2500);
  await b.shot(`${output}/2-offline-walking.jpg`);
  await tap2(`document.querySelector('[aria-label="Browse exhibits"]')`);
  await b.waitFor(`!!document.querySelector('dialog.exhibit-view[open]')`, 10000);
  await b.waitFor(`(() => { const i = document.querySelector('dialog[open] img'); return i && i.complete && i.naturalWidth > 0; })()`, 15000).then(
    () => check("offline: exhibit image loads", true),
    () => check("offline: exhibit image loads", false),
  );
  await b.eval(`[...document.querySelectorAll('dialog[open] [role="tab"]')].find(t => /History/i.test(t.textContent))?.click()`);
  await b.waitFor(`(document.querySelector('dialog[open] [role="tabpanel"]')?.innerText ?? '').length > 200`, 10000).then(
    () => check("offline: exhibit history text loads", true),
    () => check("offline: exhibit history text loads", false),
  );
  // An audio guide plays offline (Mansa Musa is first in the catalogue with audio).
  for (let i = 0; i < 40 && !(await b.eval(`!!document.querySelector('dialog[open] .exhibit-audio__play')`)); i++) {
    await b.eval(`[...document.querySelectorAll('dialog[open] button')].find(x => /^Next ·/.test(x.textContent.trim()))?.click()`);
    await b.sleep(150);
  }
  await tap2(`document.querySelector('dialog[open] .exhibit-audio__play')`);
  const audio = `document.querySelector('dialog[open] .exhibit-audio audio')`;
  await b.waitFor(`!${audio}.paused && ${audio}.currentTime > 0.3`, 15000).then(
    () => check("offline: audio guide plays (Range requests served)", true),
    () => check("offline: audio guide plays (Range requests served)", false),
  );
  await b.shot(`${output}/3-offline-exhibit.jpg`);
  await tap2(`document.querySelector('dialog[open] .exhibit-close')`);
  const settings = (await b.eval(`!!${button("/^Settings$/")}`)) ? button("/^Settings$/") : `document.querySelector('[data-guide="pause"]')`;
  await tap2(settings);
  if (!(await b.eval(`!!document.querySelector('.gallery-settings')`))) await tap2(button("/^Settings: sound, view, offline$/"));
  await b.waitFor(`/Available offline/.test(${offlineText})`, 10000).then(
    () => check("offline: Settings still says Available offline", true),
    () => check("offline: Settings still says Available offline", false),
  );
  // A dead network the browser still calls "online" (the proxy here; a
  // captive or broken Wi-Fi): choosing a track that wasn't downloaded must
  // fail quietly, say so, and not keep trying.
  const pick = (id) => b.eval(`document.querySelector('.gallery-settings input[name="music-track"][value="${id}"]').click()`);
  await pick("hush");
  await b.waitFor(`/couldn’t be loaded/.test(document.querySelector('.gallery-settings')?.innerText ?? '')`, 15000).then(
    () => check("dead network: a missing track says it couldn't be loaded", true),
    () => check("dead network: a missing track says it couldn't be loaded", false),
  );
  await b.sleep(1500);
  check("dead network: no music plays from the failed track", (await b.eval(`document.querySelector('main')?.dataset.music`)) === "off");
  await pick("playlist");
  await b.sleep(500);
  check("dead network: the failure notice clears for a downloaded track",
    !(await b.eval(`/couldn’t be loaded/.test(document.querySelector('.gallery-settings')?.innerText ?? '')`)));

  // Offline as the browser reports it (airplane mode): only the downloaded
  // track (the default) can be chosen; the others say they weren't
  // downloaded; the unconfirmed one stays disabled.
  await b.send("Network.enable");
  await b.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await b.waitFor(`navigator.onLine === false`, 5000).catch(() => {});
  await b.sleep(800);
  const tracks = await b.eval(`[...document.querySelectorAll('.gallery-settings input[name="music-track"]')].map((input) => ({
    id: input.value, disabled: input.disabled, checked: input.checked,
    text: input.closest('label').innerText,
  }))`);
  const byId = Object.fromEntries(tracks.map((t) => [t.id, t]));
  check("offline music: the downloaded playlist is chosen and available",
    byId.playlist?.checked && !byId.playlist.disabled, JSON.stringify(byId.playlist));
  check("offline music: the playlist's three tracks are saved",
    ["satie", "debussy", "drone"].every((id) => !byId[id]?.disabled && /Saved for offline use/.test(byId[id]?.text ?? "")),
    ["satie", "debussy", "drone"].map((id) => `${id}: ${byId[id]?.disabled ? "disabled" : "ok"}`).join(", "));
  // The playlist plays offline and moves on to the next saved track.
  const musicEl = `(() => { const l = (window.__audios || []).filter((a) => /\\/audio\\/music\\//.test(a.src)); return l[l.length - 1] ?? null; })()`;
  const playing = (name) => b.waitFor(`(${musicEl}?.src ?? '').includes('${name}') && !${musicEl}.paused && ${musicEl}.currentTime > 0.2`, 15000).then(() => true, () => false);
  check("offline: the playlist plays from the saved copy", await playing("satie-gymnopedie"), await b.eval(`${musicEl}?.src ?? 'none'`));
  await b.eval(`(async () => { const a = ${musicEl}; if (!isFinite(a.duration)) await new Promise((r) => a.addEventListener('loadedmetadata', r, { once: true })); a.currentTime = a.duration - 0.8; })()`);
  check("offline: the playlist moves on to the next saved track", await playing("debussy-arabesque"), await b.eval(`${musicEl}?.src ?? 'none'`));
  check("offline music: a track that wasn't downloaded is marked and can't be chosen",
    byId.hush?.disabled && /Not downloaded: unavailable offline/.test(byId.hush.text), JSON.stringify(byId.hush));
  check("offline music: the unconfirmed track stays disabled",
    byId.roaming?.disabled && /confirms/.test(byId.roaming.text), JSON.stringify(byId.roaming));
  check("offline music: no track failed to load",
    !(await b.eval(`/couldn’t be loaded/.test(document.querySelector('.gallery-settings')?.innerText ?? '')`)));
  await b.shot(`${output}/4-offline-music.jpg`);

  // The home page, with every photo (hero, interior, close-up) from the copy.
  await b.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await b.goto(base + "/");
  check("offline: the home page opens", await b.eval(`document.body.innerText.length > 50`));
  // Scroll through so lazy images load, then check each one.
  const height = await b.eval(`document.documentElement.scrollHeight`);
  for (let y = 0; y < height; y += 500) {
    await b.eval(`window.scrollTo(0, ${y})`);
    await b.sleep(120);
  }
  await b.eval(`window.scrollTo(0, 0)`);
  // Lazy images off to the side (scrolling rows on phones) never start
  // otherwise; this checks the files are there, not what's on screen.
  await b.eval(`[...document.images].forEach((img) => { img.loading = "eager"; })`);
  const imagesState = `Promise.all([...document.images].map((img) => Promise.race([
    img.decode().then(() => null, () => "failed: " + (img.currentSrc || img.src)),
    new Promise((done) => setTimeout(() => done(img.complete && img.naturalWidth > 0 ? null : "not loaded: " + (img.currentSrc || img.src)), 15000)),
  ])))`;
  const broken = (await b.eval(imagesState)).filter(Boolean);
  const count = await b.eval(`document.images.length`);
  const hero = await b.eval(`[...document.images].filter((img) => /images.(hero|gallery-interior|exhibit-portrait-context)/.test(img.currentSrc)).length`);
  check("offline: every home-page image loads, including the hero and interior photos",
    broken.length === 0 && hero >= 3, broken.length ? broken.join(", ") : `${count} images, ${hero} home photos`);
  await b.shot(`${output}/5-offline-home.jpg`);
  await b.close();

  // ---------- Remove ----------
  b = await launch({ profile });
  const tap3 = await open(b);
  await b.goto(base + "/gallery");
  await b.waitFor(`!!${button("/Download for offline use/")}`, 120000, 500);
  await tap3(button("/Download for offline use/"));
  await b.waitFor(`/Available offline/.test(${offlineText})`, 20000);
  await tap3(button("/^Remove offline copy$/"));
  await b.waitFor(`/Download gallery for offline use/.test(${offlineText})`, 10000).catch(() => {});
  await b.sleep(1000);
  const left = await b.eval(`caches.keys()`);
  check("Remove deletes the saved copy", !left.some((n) => n.startsWith("azania-offline")), left.join(", "));
  const errs = b.logs.filter((l) => /\[error\]|exception/i.test(l) && !/ERR_PROXY|net::/.test(l));
  check("no console errors", errs.length === 0, errs.slice(0, 3).join(" | ").slice(0, 300));
} catch (e) {
  aborted = e.message;
  console.log("ABORTED:", e.message);
  await b.shot(`${output}/abort.jpg`).catch(() => {});
} finally {
  writeFileSync(`${output}/browser-console.log`, b.logs.join("\n"));
  await b.close();
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch (error) {
    console.log(`Could not remove the test Chrome profile: ${error.message}`);
  }
  finish(aborted);
}
