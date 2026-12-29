// Phone and desktop layout: the gallery controls fit without overlapping,
// exhibit details never run off the screen (Close stays reachable), the
// controls hint is brief and dismissible, Settings fits and remembers the field
// of view, and turning the phone while walking, reading an exhibit or using the
// map keeps everything on screen. Run against a running build:
//   BASE_URL=http://localhost:3000 [MOBILE=1] node tests/browser/layout.browser.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { launch, suite } from "./cdp.mjs";

const { base, mobile, output, check, finish } = suite("layout");
const hook = readFileSync(new URL("./camera-hook.js", import.meta.url), "utf8");

// Sizes in CSS pixels. "text-150" is a 390 px phone with text at 150 %
// (Android font scaling zooms the page, so it lays out at 260 px).
const views = mobile
  ? [
      { name: "portrait", w: 390, h: 844, turned: { w: 844, h: 390 } },
      { name: "narrow", w: 320, h: 568, turned: { w: 568, h: 320 } },
      { name: "landscape-small", w: 667, h: 375, turned: { w: 375, h: 667 } },
      { name: "text-150", w: 260, h: 563 },
    ]
  : [
      { name: "desktop", w: 1440, h: 900 },
      { name: "laptop", w: 1024, h: 640 },
    ];

const button = (re) =>
  `[...document.querySelectorAll('button, a')].find(x => (${re}.test(x.textContent.trim()) || ${re}.test(x.getAttribute('aria-label') ?? '')) && x.getClientRects().length > 0 && !x.closest('[inert]'))`;

// Every visible piece of the walking HUD: none may overlap or leave the screen.
const hudReport = `(() => {
  const sel = ['.gallery-header', '.touch-movement', '.gallery-hint-card', '.gallery-notice', '.look-pad', '.gallery-audio-dock', '.exhibit-hover-hint', '.gallery-tour-bar'];
  const boxes = sel.flatMap(s => [...document.querySelectorAll(s)]
    .filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[inert]'))
    .map(e => ({ s, r: e.getBoundingClientRect() })));
  const overlaps = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i].r, c = boxes[j].r;
    if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) overlaps.push(boxes[i].s + ' × ' + boxes[j].s);
  }
  const offscreen = boxes.filter(b => b.r.left < -1 || b.r.top < -1 || b.r.right > innerWidth + 1 || b.r.bottom > innerHeight + 1).map(b => b.s);
  const buttons = [...document.querySelectorAll('.gallery-header button, .gallery-header a')].filter(e => e.getClientRects().length);
  const smallButtons = buttons.filter(e => { const r = e.getBoundingClientRect(); return r.width < 32 || r.height < 32; }).map(e => e.getAttribute('aria-label') || e.textContent.trim());
  const coverage = boxes.reduce((sum, b) => sum + b.r.width * b.r.height, 0) / (innerWidth * innerHeight);
  return { overlaps, offscreen, smallButtons, coverage: +coverage.toFixed(2), docWidth: document.documentElement.scrollWidth };
})()`;

// Exhibit details: nothing wider than the screen, no clipped text, Close on screen.
const exhibitReport = `(() => {
  const d = document.querySelector('dialog.exhibit-view[open]');
  if (!d) return null;
  const offscreen = [...d.querySelectorAll('*')].filter(e => {
    if (!e.getClientRects().length || e.closest('.sr-only')) return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1);
  }).map(e => String(e.className || e.tagName));
  const clipped = [...d.querySelectorAll('h2, h3, p, dd, dt, a, button, summary, span, li')].filter(e => e.getClientRects().length && e.getBoundingClientRect().width > 1 && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX !== 'visible' && !e.closest('.sr-only')).map(e => String(e.className || e.tagName) + ': ' + e.textContent.trim().slice(0, 30));
  const close = d.querySelector('.exhibit-close').getBoundingClientRect();
  const fonts = [...d.querySelectorAll('p, dd, li, .exhibit-tab, button')].filter(e => e.getClientRects().length && e.textContent.trim()).map(e => parseFloat(getComputedStyle(e).fontSize));
  return {
    offscreen: [...new Set(offscreen)].slice(0, 8),
    clipped: clipped.slice(0, 8),
    closeVisible: close.top >= 0 && close.left >= 0 && close.bottom <= innerHeight && close.right <= innerWidth,
    smallestFont: Math.min(...fonts),
    docWidth: document.documentElement.scrollWidth,
  };
})()`;

let aborted = null;
const b = await launch();
try {
  await b.send("Page.addScriptToEvaluateOnNewDocument", { source: hook });
  const tap = async (expr) => {
    const p = await b.eval(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView?.({ block: 'nearest' }); const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    if (!p) throw new Error("not found: " + expr);
    if (mobile) {
      await b.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: p[0], y: p[1] }] });
      await b.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else await b.click(p[0], p[1]);
    await b.sleep(450);
  };
  // Leaves mouse-look for the controls panel (headless Chrome doesn't always
  // turn a synthetic Escape into a pointer-lock exit, so release it directly).
  const escape = async () => {
    await b.eval(`document.exitPointerLock?.()`);
    await b.sleep(400);
    if (!(await b.eval(`!!document.querySelector('.gallery-controls')`))) await tap(`document.querySelector('[data-guide="pause"]')`);
    await b.waitFor(`!!document.querySelector('.gallery-controls')`, 5000);
  };
  const setView = (w, h) => b.viewport(w, h, mobile ? 3 : 1, mobile);
  const hudOk = async (label) => {
    const r = await b.eval(hudReport);
    check(`${label}: walking controls don't overlap`, r.overlaps.length === 0, r.overlaps.join(", "));
    check(`${label}: walking controls fit on screen`, r.offscreen.length === 0 && r.docWidth <= (await b.eval("innerWidth")), r.offscreen.join(", "));
    check(`${label}: toolbar buttons are at least 32 px`, r.smallButtons.length === 0, r.smallButtons.join(", "));
    check(`${label}: controls leave most of the room visible`, r.coverage < 0.33, `${Math.round(r.coverage * 100)} % covered`);
  };
  const exhibitOk = async (label) => {
    const top = await b.eval(exhibitReport);
    check(`${label}: exhibit fits the screen width`, top.offscreen.length === 0, top.offscreen.join(", "));
    check(`${label}: no clipped exhibit text`, top.clipped.length === 0, top.clipped.join(" | "));
    check(`${label}: Close visible`, top.closeVisible);
    check(`${label}: text stays readable (≥ 12 px)`, top.smallestFont >= 12, `${top.smallestFont} px`);
    await b.eval(`(() => { document.querySelectorAll('dialog[open] details').forEach(d => d.open = true); for (const s of ['.exhibit-body', '.exhibit-info']) { const e = document.querySelector(s); if (e) e.scrollTop = e.scrollHeight; } })()`);
    await b.sleep(300);
    const bottom = await b.eval(exhibitReport);
    check(`${label}: long details scroll and Close stays reachable`, bottom.closeVisible && bottom.offscreen.length === 0, bottom.offscreen.join(", "));
  };

  for (const [index, view] of views.entries()) {
    const label = view.name;
    await setView(view.w, view.h);
    await b.goto(base + "/gallery");
    await b.eval(`sessionStorage.clear(); sessionStorage.setItem("azania:gallery-guide:v1", "seen"); localStorage.clear()`);
    await b.goto(base + "/gallery");
    await b.waitFor(`${button("/^Start exploring$/")}?.disabled === false`, 180000, 500);
    check(`${label}: first-visit page explains offline download`, await b.eval(`!!${button("/Download for offline use/")}`));
    await tap(button("/^Start exploring$/"));
    if (!mobile) {
      // Mouse-look starts; the hint says how to get the cursor back.
      await b.waitFor(`!!document.querySelector('.gallery-hint-card')`, 5000).catch(() => {});
      check(`${label}: controls hint shown when exploring starts`, await b.eval(`/Esc for controls/.test(document.querySelector('.gallery-hint-card')?.textContent ?? '')`));
      await escape();
      await tap(button("/^Use drag-to-look$/"));
      await tap(button("/^Resume exploring$/"));
    }
    await b.waitFor(`!!document.querySelector('.gallery-hint-card')`, 5000).catch(() => {});
    check(`${label}: no crosshair`, await b.eval(`!document.querySelector('.gallery-crosshair')`));
    check(`${label}: compact hint visible on entry`, await b.eval(`!!document.querySelector('.gallery-hint-card')`));
    check(`${label}: no persistent instruction box`, await b.eval(`!document.querySelector('.gallery-mode-hint, .gallery-walk-hint, .gallery-build-note:not([hidden])') || getComputedStyle(document.querySelector('.gallery-build-note') ?? document.body).display === 'none' || innerWidth > 760`));
    await hudOk(label);
    await b.shot(`${output}/${label}-1-walking.jpg`);

    // The hint goes away after the visitor moves (only once: then dismissed).
    if (index === 0) {
      if (mobile) {
        const j = await b.eval(`(() => { const r = document.querySelector('.movement-joystick').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
        await b.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: j[0], y: j[1] }] });
        await b.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: j[0], y: j[1] - 40 }] });
        const gone = await b.waitFor(`!document.querySelector('.gallery-hint-card')`, 20000, 300).then(() => true, () => false);
        await b.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        check(`${label}: hint hides itself after walking`, gone);
      } else {
        await b.send("Input.dispatchKeyEvent", { type: "keyDown", key: "w", code: "KeyW", windowsVirtualKeyCode: 87 });
        const gone = await b.waitFor(`!document.querySelector('.gallery-hint-card')`, 20000, 300).then(() => true, () => false);
        await b.send("Input.dispatchKeyEvent", { type: "keyUp", key: "w", code: "KeyW", windowsVirtualKeyCode: 87 });
        check(`${label}: hint hides itself after walking`, gone);
      }
      await b.goto(base + "/gallery");
      await b.waitFor(`${button("/^Start exploring$/")}?.disabled === false`, 180000, 500);
      await tap(button("/^Start exploring$/"));
      if (!mobile) {
        await escape();
        await tap(button("/^Use drag-to-look$/"));
        await tap(button("/^Resume exploring$/"));
      }
      await b.sleep(1500);
      check(`${label}: hint not shown again in this visit`, await b.eval(`!document.querySelector('.gallery-hint-card')`));
      // Help brings it back.
      await tap(`document.querySelector('[aria-label="Help"]')`);
      await tap(button("/^Show the controls hint again$/"));
      await b.waitFor(`!!document.querySelector('.gallery-hint-card')`, 3000).catch(() => {});
      check(`${label}: Help → Show the controls hint again`, await b.eval(`!!document.querySelector('.gallery-hint-card')`));
      await tap(`document.querySelector('[aria-label="Dismiss controls hint"]')`);
      check(`${label}: the hint's close button dismisses it`, await b.eval(`!document.querySelector('.gallery-hint-card')`));
    } else {
      await tap(`document.querySelector('[aria-label="Dismiss controls hint"]')`);
      check(`${label}: the hint's close button dismisses it`, await b.eval(`!document.querySelector('.gallery-hint-card')`));
    }

    // Exhibit details with the longest title and credits.
    await b.waitFor(`!document.querySelector('[aria-label="Browse exhibits"]')?.disabled`, 60000);
    await tap(`document.querySelector('[aria-label="Browse exhibits"]')`);
    await b.waitFor(`!!document.querySelector('dialog.exhibit-view[open]')`, 10000);
    const longest = await b.eval(`(async () => {
      let best = { len: 0, steps: 0 };
      for (let i = 0; i < 40; i++) {
        const t = document.querySelector('dialog[open] #exhibit-title')?.textContent ?? '';
        if (t.length > best.len) best = { len: t.length, steps: i, title: t };
        const next = [...document.querySelectorAll('dialog[open] button')].find(x => /^Next ·/.test(x.textContent.trim()));
        if (!next) break;
        next.click();
        await new Promise(r => setTimeout(r, 120));
      }
      return best;
    })()`);
    // Walk back to the longest title.
    await b.eval(`(async () => {
      while ((document.querySelector('dialog[open] #exhibit-title')?.textContent ?? '') !== ${JSON.stringify(longest.title)}) {
        const prev = [...document.querySelectorAll('dialog[open] button')].find(x => /^Previous ·/.test(x.textContent.trim()));
        if (!prev) break;
        prev.click();
        await new Promise(r => setTimeout(r, 120));
      }
    })()`);
    await b.sleep(800);
    await exhibitOk(`${label} (“${longest.title}”)`);
    await b.shot(`${output}/${label}-2-exhibit.jpg`);
    // Each tab fits too.
    const tabs = await b.eval(`[...document.querySelectorAll('dialog[open] [role="tab"]')].length`);
    for (let t = 0; t < tabs; t++) {
      await b.eval(`document.querySelectorAll('dialog[open] [role="tab"]')[${t}].click()`);
      await b.sleep(250);
      const r = await b.eval(exhibitReport);
      check(`${label}: tab ${t + 1} fits, Close visible`, r.offscreen.length === 0 && r.closeVisible, r.offscreen.join(", "));
    }

    if (view.turned) {
      // Turning the phone while reading.
      await setView(view.turned.w, view.turned.h);
      await b.sleep(800);
      await exhibitOk(`${label} → turned, exhibit open`);
      await b.shot(`${output}/${label}-3-exhibit-turned.jpg`);
      await setView(view.w, view.h);
      await b.sleep(500);
    }
    await tap(`document.querySelector('dialog[open] .exhibit-close')`);
    await b.sleep(500);

    if (view.turned) {
      // Turning while walking.
      await setView(view.turned.w, view.turned.h);
      await b.sleep(800);
      await hudOk(`${label} → turned, walking`);
      await b.shot(`${output}/${label}-4-walking-turned.jpg`);
      // …and with the map open.
      await tap(`document.querySelector('[aria-label="Gallery map"]')`);
      await b.waitFor(`!!document.querySelector('.gallery-map')`, 5000);
      await setView(view.w, view.h);
      await b.sleep(800);
      const map = await b.eval(`(() => { const m = document.querySelector('.gallery-map').getBoundingClientRect(); const c = document.querySelector('[aria-label="Close gallery map"]').getBoundingClientRect(); return { fits: m.left >= -1 && m.right <= innerWidth + 1, close: c.top >= 0 && c.bottom <= innerHeight && c.right <= innerWidth }; })()`);
      check(`${label}: map fits after turning back, Close visible`, map.fits && map.close, JSON.stringify(map));
      await b.shot(`${output}/${label}-5-map.jpg`);
      await tap(`document.querySelector('[aria-label="Close gallery map"]')`);
    }

    // Settings: fits, and the field of view applies and persists.
    const openSettings = (await b.eval(`!!${button("/^Settings$/")}`))
      ? button("/^Settings$/")
      : `document.querySelector('[data-guide="pause"]')`;
    await tap(openSettings);
    if (!(await b.eval(`!!document.querySelector('.gallery-settings')`))) await tap(button("/^Settings: sound, view, offline$/"));
    await b.waitFor(`!!document.querySelector('.gallery-settings')`, 5000);
    const panel = await b.eval(`(() => {
      const p = document.querySelector('.gallery-settings');
      const r = p.getBoundingClientRect();
      const close = p.querySelector('[aria-label="Close settings"]').getBoundingClientRect();
      const wide = [...p.querySelectorAll('*')].filter(e => e.getClientRects().length && e.getBoundingClientRect().right > innerWidth + 1).map(e => String(e.className || e.tagName));
      return { fits: r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1, close: close.top >= 0 && close.bottom <= innerHeight, wide: [...new Set(wide)].slice(0, 5), scrolls: p.scrollHeight > p.clientHeight ? getComputedStyle(p).overflowY : 'fits' };
    })()`);
    check(`${label}: Settings fits the screen, Close visible`, panel.fits && panel.close && panel.wide.length === 0, panel.wide.join(", "));
    check(`${label}: Settings scrolls when taller than the screen`, panel.scrolls === "fits" || /auto|scroll/.test(panel.scrolls), panel.scrolls);
    await b.shot(`${output}/${label}-6-settings.jpg`);
    if (index === 0) {
      const fovInput = `[...document.querySelectorAll('.gallery-settings input[type="range"]')].find(i => i.min === '50')`;
      check(`${label}: FOV slider labelled with range and default`, await b.eval(`(() => { const i = ${fovInput}; return !!i && i.min === '50' && i.max === '90' && i.value === '65' && !!i.labels?.length; })()`));
      await b.eval(`(() => { const i = ${fovInput}; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '80'); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await b.waitFor(`Math.round(window.__cap.camera?.fov ?? 0) === 80`, 10000).catch(() => {});
      check(`${label}: changing FOV changes the camera`, await b.eval(`Math.round(window.__cap.camera?.fov ?? 0) === 80`), String(await b.eval(`window.__cap.camera?.fov`)));
      await b.goto(base + "/gallery");
      await b.waitFor(`${button("/^Start exploring$/")}?.disabled === false`, 180000, 500);
      await tap(button("/^Start exploring$/"));
      if (!mobile) {
        await escape();
        await tap(button("/^Use drag-to-look$/"));
        await tap(button("/^Resume exploring$/"));
      }
      await b.waitFor(`Math.round(window.__cap.camera?.fov ?? 0) === 80`, 15000).catch(() => {});
      check(`${label}: FOV remembered on the next visit`, await b.eval(`Math.round(window.__cap.camera?.fov ?? 0) === 80`));
      if (view.turned) {
        await setView(view.turned.w, view.turned.h);
        await b.sleep(800);
        check(`${label}: FOV kept after turning the phone`, await b.eval(`Math.round(window.__cap.camera?.fov ?? 0) === 80`));
        await setView(view.w, view.h);
      }
      await tap(openSettings);
      if (!(await b.eval(`!!document.querySelector('.gallery-settings')`))) await tap(button("/^Settings: sound, view, offline$/"));
      await tap(button("/^Reset$/"));
      check(`${label}: Reset returns FOV to 65`, await b.eval(`(${fovInput}).value === '65'`));
    }
    await tap(`document.querySelector('[aria-label="Close settings"]')`);
  }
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
