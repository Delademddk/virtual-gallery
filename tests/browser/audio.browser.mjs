// Exhibit audio guides in the gallery: catalogue mapping, on-demand loading,
// play/pause, seeking, replay, switching and closing, load errors, and the
// gallery music pausing and coming back. Run against a running build:
//   BASE_URL=http://localhost:3000 [MOBILE=1] node tests/browser/audio.browser.mjs
import { writeFileSync } from "node:fs";
import { launch, suite } from "./cdp.mjs";

const { base, mobile, output, check, finish } = suite("audio");
const b = await launch();
const requests = [];
let aborted = null;
try {
  await b.send("Page.addScriptToEvaluateOnNewDocument", { source: `try { sessionStorage.setItem("azania:gallery-guide:v1", "seen"); } catch {}` });
  await b.send("Network.enable");
  b.on((m) => {
    if (m.method === "Network.requestWillBeSent") requests.push(m.params.request.url);
  });
  if (mobile) await b.viewport(390, 844, 3, true);
  else await b.viewport(1440, 900, 1);
  await b.goto(base + "/gallery");
  const realClick = async (selectorExpr) => {
    const r = await b.eval(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView({block: 'center'}); const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    if (!r) throw new Error("not found: " + selectorExpr);
    if (mobile) {
      for (const type of ["touchStart", "touchEnd"])
        await b.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: r[0], y: r[1] }] });
    } else await b.click(r[0], r[1]);
  };
  const byText = (re) => `[...document.querySelectorAll('button, a')].find(x => ${re}.test(x.textContent) && x.getClientRects().length > 0)`;
  await b.waitFor(`!!(${byText("/^start exploring$/i")})`, 180000, 1000);
  await b.waitFor(`!${byText("/^start exploring$/i")}?.disabled`, 180000, 500);
  // Desktop enters with drag-to-look so gallery music keeps playing (mouse-look
  // would need Escape to reach the toolbar, and Escape pauses the music).
  await realClick(byText(mobile ? "/^start exploring$/i" : "/^use drag-to-look$/i"));
  await b.sleep(1500);
  // The mixer (src/lib/galleryAudio.ts) reports its state on the gallery:
  // "full", "ducked" (quiet, under speech) or "off".
  const music = `document.querySelector('main.gallery-page').dataset.music`;
  const musicIs = (level, timeout = 3000) => b.waitFor(`${music} === '${level}'`, timeout).then(() => true, () => false);
  check("gallery music starts after entering (user gesture)", await musicIs("full", 8000), await b.eval(music));
  const narrationBefore = requests.filter((u) => /narration/.test(u)).length;
  check("no narration downloaded on gallery open", narrationBefore === 0, `${narrationBefore} requests`);

  await b.waitFor(`!document.querySelector('[aria-label="Browse exhibits"]').disabled`, 60000);
  await b.eval(`document.exitPointerLock?.()`);
  await realClick(`document.querySelector('[aria-label="Browse exhibits"]')`);
  await b.waitFor(`!!document.querySelector('dialog[open] #exhibit-title')`, 10000);

  // Walk the whole catalogue with Next and record what each exhibit offers.
  const state = `(() => { const d = document.querySelector('dialog[open]'); const a = d.querySelector('.exhibit-audio audio'); return { title: d.querySelector('#exhibit-title').textContent.trim(), audio: a ? a.getAttribute('src') : null, soon: !!d.querySelector('.exhibit-audio--soon'), transcript: d.querySelector('.exhibit-transcript')?.textContent.trim() ?? null, preload: a?.preload ?? null }; })()`;
  const seen = [];
  for (let i = 0; i < 40; i++) {
    const s = await b.eval(state);
    seen.push(s);
    const hasNext = await b.eval(`!!${byText("/^Next ·/")}`);
    if (!hasNext) break;
    await b.eval(`${byText("/^Next ·/")}.click()`);
    await b.sleep(250);
  }
  console.log("\nCatalogue:");
  for (const s of seen) console.log(`  ${s.title.padEnd(36)} ${s.audio ? s.audio.replace(/\?v=.*/, "") + "  [preload=" + s.preload + "]" : s.soon ? "coming soon" : "??"}`);
  const expected = {
    "African Mask": "african-mask", "Battle of Adwa (1896)": "battle-of-adwa-1896", "Benin Brass Plaque": "benin-brass-plaque",
    "Cave Painting from Tassili n'Ajjer": "cave-painting-from-tassili-najjer", "Dr Kwame Nkrumah": "dr-kwame-nkrumah",
    "Great Mosque of Timbuktu": "great-mosque-of-timbuktu", "Great Pyramid of Giza": "great-pyramid-of-giza",
    "Kuba Cloth Textile": "kuba-cloth-textile", "Lalibela Rock-Hewn Churches": "lalibela-rock-hewn-churches",
    "Maasai Warriors": "maasai-warriors", "Mansa Musa": "mansa-musa", "Ndebele Painted Houses": "ndebele-painted-houses",
    "Nelson Mandela": "nelson-mandela", "Portrait of Queen Nzinga": "portrait-of-queen-nzinga",
    "Slave Trade Memorial": "slave-trade-memorial",
  };
  // Recordings added on 22 Dec 2026 (each also gets the seek and switch checks below).
  const added = ["Battle of Adwa (1896)", "Cave Painting from Tassili n'Ajjer", "Great Mosque of Timbuktu", "Kuba Cloth Textile", "Maasai Warriors", "Ndebele Painted Houses", "Portrait of Queen Nzinga"];
  for (const [title, slug] of Object.entries(expected)) {
    const s = seen.find((x) => x.title === title);
    const folder = slug === "mansa-musa" ? "narration-with-music" : "narration-levelled";
    check(`"${title}" plays ${folder}/${slug}.m4a`, s && s.audio && s.audio.startsWith(`/audio/${folder}/${slug}.m4a`), s ? s.audio : "exhibit not in catalogue");
  }
  const others = seen.filter((s) => !expected[s.title]);
  // Every painting has a recording now; exhibits without one (the 3D artifacts,
  // which the small CI fixture room doesn't contain) still say "coming soon".
  check("all 15 paintings found with a recording", Object.keys(expected).every((t) => seen.some((s) => s.title === t && s.audio && !s.soon)));
  check("exhibits without a recording show 'coming soon'", others.every((s) => s.soon && !s.audio), `${others.length} exhibits`);
  check("narrated exhibits use preload=none", seen.filter((s) => s.audio).every((s) => s.preload === "none"));
  check("still no narration downloaded after browsing all", requests.filter((u) => /narration/.test(u)).length === 0);

  // Go back to an exhibit with narration.
  const goTo = async (title) => {
    const current = () => b.eval(`document.querySelector('dialog[open] #exhibit-title').textContent.trim()`);
    for (const dir of ["/^Previous ·/", "/^Next ·/"]) {
      for (let i = 0; i < 40; i++) {
        if ((await current()) === title) return;
        if (!(await b.eval(`!!${byText(dir)}`))) break;
        await b.eval(`${byText(dir)}.click()`);
        await b.sleep(150);
      }
    }
    if ((await current()) !== title) throw new Error("could not reach " + title);
  };
  await goTo("Mansa Musa");
  const audio = `document.querySelector('dialog[open] .exhibit-audio audio')`;
  const play = `document.querySelector('dialog[open] .exhibit-audio__play')`;
  await realClick(play);
  await b.waitFor(`!${audio}.paused && ${audio}.currentTime > 0.3`, 15000);
  check("Play starts narration", true);
  check("only the requested file downloaded", requests.filter((u) => /narration/.test(u)).every((u) => /mansa-musa/.test(u)));
  check("Mansa Musa (its own music bed): gallery music stops, no double music", await musicIs("off"));
  check("Mansa Musa shows the music credit", await b.eval(`/Evolving Drone.*indigo\\.cloud.*CC0/.test(document.body.innerText)`));
  const shownDuration = await b.eval(`document.querySelector('dialog[open] .exhibit-audio__time').textContent`);
  check("duration shown", /\/ 0:5\d/.test(shownDuration), shownDuration);
  check("play button now says Pause", await b.eval(`${play}.getAttribute('aria-label') === 'Pause audio guide'`));
  // Seek with a real click 60% along the slider.
  const slider = await b.eval(`(() => { const r = document.querySelector('dialog[open] .exhibit-audio__track input').getBoundingClientRect(); return [r.x, r.y + r.height / 2, r.width]; })()`);
  const sx = slider[0] + slider[2] * 0.6, sy = slider[1];
  if (mobile) {
    await b.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: sx, y: sy }] });
    await b.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else await b.click(sx, sy);
  await b.sleep(600);
  const t = await b.eval(`${audio}.currentTime`);
  check("seeking moves playback", t >= 25 && t < 36, t.toFixed(2));
  await realClick(play);
  await b.sleep(400);
  check("Pause pauses narration", await b.eval(`${audio}.paused`));
  check("music restored after pausing narration", await musicIs("full"));
  await realClick(`document.querySelector('dialog[open] .exhibit-audio__replay')`);
  await b.sleep(800);
  const rt = await b.eval(`${audio}.currentTime`);
  check("Replay restarts from the beginning", !(await b.eval(`${audio}.paused`)) && rt < 2, rt.toFixed(2));
  check("music stops again during replay", await musicIs("off"));
  // Seek near the end and let it finish.
  await b.eval(`${audio}.currentTime = ${audio}.duration - 0.6`);
  await b.waitFor(`${audio}.ended`, 5000);
  await b.sleep(300);
  check("music restored when narration ends", await musicIs("full"));

  // Switch exhibits during narration.
  await realClick(play);
  await b.waitFor(`!${audio}.paused`, 10000);
  const before = await b.eval(`${audio}.getAttribute('src')`);
  await realClick(byText("/^Next ·/"));
  await b.sleep(500);
  const playingAudios = await b.eval(`[...document.querySelectorAll('audio')].filter(a => !a.paused).length`);
  check("switching exhibit stops narration", playingAudios === 0, `still playing: ${playingAudios}; was ${before.replace(/\?.*/, "")}`);
  check("music restored after switching", await musicIs("full"));

  // Closing during narration.
  await goTo("Nelson Mandela");
  await realClick(play);
  await b.waitFor(`!${audio}.paused`, 10000);
  check("second recording plays (Nelson Mandela)", true);
  check("ordinary guide: music ducked to a quiet bed, not stopped", await musicIs("ducked"));
  await realClick(`document.querySelector('[aria-label="Close exhibit view"]')`);
  await b.sleep(500);
  check("closing exhibit stops narration", await b.eval(`[...document.querySelectorAll('audio')].filter(a => !a.paused).length === 0`));
  check("music restored after closing", await musicIs("full"));

  // Load error, then recovery.
  await b.send("Fetch.enable", { patterns: [{ urlPattern: "*benin-brass-plaque*" }] });
  let block = true;
  let blocked = 0;
  b.on(async (m) => {
    if (m.method !== "Fetch.requestPaused") return;
    if (block) blocked++;
    if (block) await b.send("Fetch.failRequest", { requestId: m.params.requestId, errorReason: "ConnectionFailed" });
    else await b.send("Fetch.continueRequest", { requestId: m.params.requestId });
  });
  await realClick(`document.querySelector('[aria-label="Browse exhibits"]')`);
  await b.waitFor(`!!document.querySelector('dialog[open] #exhibit-title')`, 10000);
  await goTo("Benin Brass Plaque");
  await realClick(play);
  // A slow (software-rendered) page can miss a tap: if no download was even
  // attempted, tap Play once more.
  await b.waitFor(`!${audio}.paused`, 5000).catch(() => {});
  if (blocked === 0 && (await b.eval(`${audio}.paused`))) {
    console.log("Play tap not registered; tapping again");
    await realClick(play);
  }
  await b.waitFor(`/couldn’t play/.test(document.querySelector('dialog[open] .exhibit-audio__status').textContent)`, 25000).then(
    () => check("network failure shows the error message", true),
    () => check("network failure shows the error message", false, "no message"),
  );
  check("music not left ducked after a failed load", await musicIs("full"));
  block = false;
  await realClick(play);
  await b.waitFor(`!${audio}.paused && ${audio}.currentTime > 0.2`, 10000).then(
    () => check("Play again recovers after the error", true),
    () => check("Play again recovers after the error", false),
  );
  await realClick(play);
  await realClick(`document.querySelector('[aria-label="Close exhibit view"]')`);
  await b.sleep(400);
  // Every recording actually decodes and plays.
  await realClick(`document.querySelector('[aria-label="Browse exhibits"]')`);
  await b.waitFor(`!!document.querySelector('dialog[open] #exhibit-title')`, 10000);
  for (const title of Object.keys(expected)) {
    await goTo(title);
    await realClick(play);
    const started = () => b.waitFor(`!${audio}.paused && ${audio}.currentTime > 0.3`, 15000).then(() => true, () => false);
    // A slow (software-rendered) page can miss a tap; try once more before failing.
    let ok = await started();
    if (!ok && (await b.eval(`${audio}.paused`))) {
      await realClick(play);
      ok = await started();
    }
    const d = (await b.eval(`${audio}.duration || 0`)) ?? 0;
    check(`plays: ${title}`, ok && d > 30, `duration ${d.toFixed(1)}s`);
    await realClick(play);
    await b.sleep(200);
  }
  // Each new recording: seek with a real click on the slider, then switch
  // exhibit mid-narration (narration stops, gallery music comes back).
  const seekTo = async (fraction) => {
    const r = await b.eval(`(() => { const r = document.querySelector('dialog[open] .exhibit-audio__track input').getBoundingClientRect(); return [r.x, r.y + r.height / 2, r.width]; })()`);
    const x = r[0] + r[2] * fraction;
    if (mobile) {
      await b.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: r[1] }] });
      await b.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else await b.click(x, r[1]);
  };
  for (const title of added) {
    await goTo(title);
    await realClick(play);
    let ok = await b.waitFor(`!${audio}.paused && ${audio}.currentTime > 0.3`, 15000).then(() => true, () => false);
    if (!ok && (await b.eval(`${audio}.paused`))) {
      await realClick(play);
      ok = await b.waitFor(`!${audio}.paused && ${audio}.currentTime > 0.3`, 15000).then(() => true, () => false);
    }
    const d = (await b.eval(`${audio}.duration || 0`)) ?? 0;
    await seekTo(0.6);
    await b.sleep(800);
    const t = (await b.eval(`${audio}.currentTime`)) ?? 0;
    const shown = await b.eval(`document.querySelector('dialog[open] .exhibit-audio__time').textContent`);
    check(`${title}: plays, seeks to 60%`, ok && d > 30 && t > d * 0.5 && t < d * 0.75 && !(await b.eval(`${audio}.paused`)), `${t.toFixed(1)} of ${d.toFixed(1)} s, shows ${shown}`);
    check(`${title}: music ducked while it plays`, await musicIs("ducked"));
    const nextLink = (await b.eval(`!!${byText("/^Next ·/")}`)) ? "/^Next ·/" : "/^Previous ·/";
    await b.eval(`${byText(nextLink)}.click()`);
    await b.sleep(500);
    const playing = await b.eval(`[...document.querySelectorAll('audio')].filter(a => !a.paused).length`);
    check(`${title}: switching stops it and restores music`, playing === 0 && (await musicIs("full")), `still playing: ${playing}`);
  }
  await realClick(`document.querySelector('[aria-label="Close exhibit view"]')`);
  await b.sleep(400);
  await realClick(`document.querySelector('[aria-label="Browse exhibits"]')`);
  await b.waitFor(`!!document.querySelector('dialog[open] #exhibit-title')`, 10000);
  await goTo("Mansa Musa");
  await b.shot(`${output}/mansa-musa.jpg`);
  await realClick(`document.querySelector('[aria-label="Close exhibit view"]')`);
  const errs = b.logs.filter((l) => /\[error\]|exception/i.test(l));
  check("no console errors", errs.length === 0, errs.slice(0, 3).join(" | ").slice(0, 300));
} catch (e) {
  aborted = e.message;
  console.log("ABORTED:", e.message);
  await b.shot(`${output}/abort.jpg`).catch(() => {});
} finally {
  writeFileSync(`${output}/browser-console.log`, b.logs.join("\n"));
  await b.close();
  finish(aborted);
}
