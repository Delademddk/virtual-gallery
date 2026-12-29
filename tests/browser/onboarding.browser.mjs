// Gallery onboarding and control modes: welcome options, the feature guide,
// mouse-look and Escape, the controls panel, drag-to-look, touch controls and
// the pointer-lock-denied fallback. Run against a running build:
//   BASE_URL=http://localhost:3000 [MOBILE=1] node tests/browser/onboarding.browser.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { launch, softwareRendering, suite } from "./cdp.mjs";

const { base: BASE, mobile, output, check, skip, finish } = suite("onboarding");
// Checks that need the camera to move frame by frame. With software rendering
// (CI runners have no GPU) the scene draws about one frame every five seconds,
// so these results would be meaningless either way; they are skipped there and
// run on any machine with a GPU.
const checkMotion = softwareRendering
  ? (label) => skip(label, "camera motion needs GPU rendering; run locally")
  : check;
const out = `${output}/shot`;
let aborted = null;
const b = await launch();
const hook = readFileSync(new URL("./camera-hook.js", import.meta.url), "utf8");
const byText = (re) => `[...document.querySelectorAll('button, a')].find(x => ${re}.test(x.textContent.trim()) && x.getClientRects().length > 0 && !x.closest('[inert]'))`;
const has = (re) => b.eval(`!!${byText(re)}`);
const pos = () => b.eval(`window.__cap.camera ? [...window.__cap.camera.position.toArray(), window.__cap.camera.rotation.y].map(v => +v.toFixed(3)) : null`);
const lockedEl = () => b.eval(`document.pointerLockElement ? document.pointerLockElement.tagName : null`);
async function tap(selectorExpr) {
  const r = await b.eval(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView({ block: 'nearest' }); const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  if (!r) throw new Error("not found: " + selectorExpr);
  if (mobile) {
    await b.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: r[0], y: r[1] }] });
    await b.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else await b.click(r[0], r[1]);
  await b.sleep(350);
}
const key = async (k, code, vk, hold = 0) => {
  await b.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk });
  if (hold >= 0) {
    if (hold) await b.sleep(hold);
    await b.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk });
  }
};
const W = (hold) => key("w", "KeyW", 87, hold);
const distance = (a, c) => Math.hypot(c[0] - a[0], c[2] - a[2]);
// Waits until the camera has moved `metres` from `from` (or the time runs out).
// Polling instead of fixed sleeps keeps this reliable at the low frame rates of
// software rendering on CI.
async function movedFrom(from, metres, timeout) {
  const start = Date.now();
  let now = await pos();
  while (Date.now() - start < timeout && distance(from, now) <= metres) {
    await b.sleep(200);
    now = await pos();
  }
  return now;
}
const ESC = () => key("Escape", "Escape", 27);
async function guideInfo() {
  return b.eval(`(() => {
    const card = document.querySelector('.gallery-guide__card');
    if (!card) return null;
    const r = card.getBoundingClientRect();
    const spot = document.querySelector('.gallery-guide__spot')?.getBoundingClientRect();
    return {
      count: card.querySelector('.gallery-guide__count').textContent,
      title: card.querySelector('h2').textContent,
      inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
      overlapsSpot: spot ? !(r.right < spot.left || r.left > spot.right || r.bottom < spot.top || r.top > spot.bottom) : false,
      spot: !!spot,
      focus: document.activeElement?.textContent.trim(),
    };
  })()`);
}
try {
  if (process.env.RM) await b.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  if (mobile) await b.viewport(390, 844, 3, true);
  else await b.viewport(1440, 900, 1);
  await b.send("Page.addScriptToEvaluateOnNewDocument", { source: hook });
  await b.goto(BASE + "/gallery");
  await b.eval(`sessionStorage.clear()`);
  await b.goto(BASE + "/gallery");
  await b.waitFor(`!!${byText("/^Start exploring$/")}`, 120000, 500);
  await b.sleep(600);

  // ---------- First entry ----------
  check("welcome offers Start exploring", await has("/^Start exploring$/"));
  check("welcome offers Show me around", await has("/^Show me around$/"));
  check(mobile ? "no drag-to-look option on touch" : "welcome offers Use drag-to-look", mobile ? !(await has("/^Use drag-to-look$/")) : await has("/^Use drag-to-look$/"));
  check("welcome explains Esc / Pause before exploring", await b.eval(`/${mobile ? "Pause" : "Esc"}/.test(document.querySelector('.gallery-entry-note')?.textContent ?? '')`));
  check("no pointer lock on arrival", (await lockedEl()) === null);
  const p0 = await pos();
  await b.sleep(1200);
  checkMotion("camera stationary on arrival", JSON.stringify(p0) === JSON.stringify(await pos()), JSON.stringify(p0));
  await b.shot(`${out}-${mobile ? "m" : "d"}-0-welcome.jpg`);

  await tap(byText("/^Start exploring$/"));
  await b.sleep(500);
  // ---------- Guide ----------
  let g = await guideInfo();
  check("guide opens on first entry", g && g.count === "Step 1 of 6", g?.count);
  check("no pointer lock during guide", (await lockedEl()) === null);
  const titles = [];
  const camBefore = await pos();
  if (!mobile) await W(800);
  checkMotion("movement paused during guide", JSON.stringify(camBefore) === JSON.stringify(await pos()));
  for (let i = 0; i < 6; i++) {
    g = await guideInfo();
    titles.push(g.title);
    check(`step ${i + 1} "${g.title}": tooltip inside viewport${g.spot ? ", clear of the highlight" : ""}`, g.inView && !g.overlapsSpot, `focus: ${g.focus}`);
    await b.shot(`${out}-${mobile ? "m" : "d"}-step${i + 1}.jpg`);
    if (i === 1) {
      await tap(byText("/^Back$/"));
      check("Back returns to step 1", (await guideInfo()).count === "Step 1 of 6");
      await tap(byText("/^Next$/"));
    }
    if (i < 5) await tap(byText("/^Next$/"));
  }
  check("guide covers walk, look, menus, map, tour, exhibits", titles.length === 6, titles.join(" / "));
  check("final step offers Start exploring", await b.eval(`document.querySelector('.gallery-guide__next').textContent === 'Start exploring'`));
  await tap(`document.querySelector('.gallery-guide__next')`);
  await b.sleep(700);
  check("guide closed", !(await guideInfo()));

  if (!mobile) {
    // ---------- Mouse-look ----------
    const lk = await lockedEl();
    check("explicit Start exploring captures the mouse", lk === "CANVAS", String(lk));
    check("controls hint when exploring starts: mouse-look and Esc", await b.eval(`/move the mouse to look.*Esc for controls/.test(document.querySelector('.gallery-hint-card')?.textContent ?? '')`));
    check("no persistent instruction box", await b.eval(`!document.querySelector('.gallery-mode-hint, .gallery-walk-hint')`));
    const a = await pos();
    await key("w", "KeyW", 87, -1); // hold W
    const bpos = softwareRendering ? await pos() : await movedFrom(a, 0.5, 8000);
    await b.send("Input.dispatchKeyEvent", { type: "keyUp", key: "w", code: "KeyW", windowsVirtualKeyCode: 87 });
    checkMotion("W walks", distance(a, bpos) > 0.5, `${distance(a, bpos).toFixed(2)} m`);
    // Escape while locked: the browser releases the lock (simulated here).
    await key("w", "KeyW", 87, -1); // hold W down...
    await b.sleep(200);
    await b.eval(`document.exitPointerLock()`); // ...Esc releases the lock
    await b.sleep(500);
    check("Escape releases pointer lock", (await lockedEl()) === null);
    check("Escape opens the compact controls", await b.eval(`!!document.querySelector('.gallery-controls')`));
    const labels = await b.eval(`[...document.querySelectorAll('.gallery-controls button')].map(x => x.textContent.trim())`);
    check("controls: Resume, Map, Tour, Exhibits, Help", ["Resume exploring", "Map", "Tour", "Exhibits", "Help"].every((l) => labels.includes(l)), labels.join(" | "));
    await tap(`document.querySelector('[aria-label="Gallery map"]')`);
    check("header toolbar clickable while the controls panel is open", await b.eval(`!!document.querySelector('.gallery-map')`));
    await ESC();
    await b.sleep(400);
    check("Resume exploring has focus", await b.eval(`document.activeElement?.textContent.trim() === 'Resume exploring'`));
    const held = await pos();
    await b.sleep(800);
    checkMotion("movement stopped while W still held", JSON.stringify(held) === JSON.stringify(await pos()));
    await b.send("Input.dispatchKeyEvent", { type: "keyUp", key: "w", code: "KeyW", windowsVirtualKeyCode: 87 });
    await b.shot(`${out}-d-controls.jpg`);
    // Every panel option, and returning without capturing the mouse.
    await tap(`[...document.querySelectorAll('.gallery-controls button')].find(x => x.textContent.trim() === 'Map')`);
    check("Map opens from controls", await b.eval(`!!document.querySelector('.gallery-map')`));
    const cam1 = await pos();
    await ESC();
    await b.sleep(400);
    check("closing map: no mouse capture", (await lockedEl()) === null);
    checkMotion("closing map: camera unchanged", JSON.stringify(cam1) === JSON.stringify(await pos()));
    check("closing map: back to controls", await b.eval(`!!document.querySelector('.gallery-controls')`));
    await tap(`[...document.querySelectorAll('.gallery-controls button')].find(x => x.textContent.trim() === 'Exhibits')`);
    check("Exhibits opens the exhibit view", await b.eval(`!!document.querySelector('dialog[open] #exhibit-title')`));
    await tap(`document.querySelector('[aria-label="Close exhibit view"]')`);
    await b.sleep(300);
    check("closing exhibit: no capture, controls shown", (await lockedEl()) === null && (await b.eval(`!!document.querySelector('.gallery-controls')`)));
    checkMotion("closing exhibit: camera kept", JSON.stringify(cam1) === JSON.stringify(await pos()));
    await tap(`[...document.querySelectorAll('.gallery-controls button')].find(x => x.textContent.trim() === 'Help')`);
    check("Help opens", await b.eval(`!!document.querySelector('.gallery-panel')`));
    await tap(byText("/^Replay the guide$/"));
    g = await guideInfo();
    check("Help replays the guide", g && g.count === "Step 1 of 6");
    await tap(byText("/^Skip guide$/"));
    check("skipping replay returns to controls (no capture)", (await lockedEl()) === null && (await b.eval(`!!document.querySelector('.gallery-controls')`)));
    await tap(`[...document.querySelectorAll('.gallery-controls button')].find(x => x.textContent.trim() === 'Tour')`);
    await b.sleep(600);
    check("Tour starts the guided tour", await b.eval(`!!document.querySelector('.gallery-tour-bar')`));
    const t0 = await pos();
    await W(700);
    const t1 = softwareRendering ? await pos() : await movedFrom(t0, 0.3, 15000);
    checkMotion("tour moves the camera", distance(t0, t1) > 0.3, `${distance(t0, t1).toFixed(2)} m`);
    check("the tour doesn't capture the mouse", (await lockedEl()) === null);
    await tap(byText("/^Walk yourself$/"));
    await b.sleep(500);
    check("Walk yourself (explicit) resumes mouse-look", (await lockedEl()) === "CANVAS");
    await b.eval(`document.exitPointerLock()`);
    await b.sleep(400);
    await tap(byText("/^Resume exploring$/"));
    await b.sleep(400);
    check("Resume exploring recaptures the mouse", (await lockedEl()) === "CANVAS");
    await b.eval(`document.exitPointerLock()`);
    await b.sleep(400);

    // ---------- Drag-to-look ----------
    await tap(byText("/^Use drag-to-look$/"));
    await tap(byText("/^Resume exploring$/"));
    await b.sleep(400);
    check("drag-to-look: no capture", (await lockedEl()) === null);
    check("drag-to-look: walking, no instruction box covering the room", await b.eval(`!document.querySelector('.gallery-controls, .gallery-map, .gallery-panel, dialog[open]') && !document.querySelector('.gallery-mode-hint, .gallery-walk-hint, .gallery-crosshair')`));
    const d0 = await pos();
    await b.send("Input.dispatchMouseEvent", { type: "mousePressed", x: 600, y: 200, button: "left", buttons: 1, clickCount: 1 });
    for (let i = 1; i <= 10; i++) {
      await b.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 600 + i * 20, y: 200, button: "left", buttons: 1 });
      await b.sleep(30);
    }
    await b.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 800, y: 200, button: "left", clickCount: 1 });
    await b.sleep(400);
    const d1 = await pos();
    checkMotion("dragging turns the view", Math.abs(d1[3] - d0[3]) > 0.1, `yaw ${d0[3]} → ${d1[3]}`);
    check("clicking the scene does not capture the mouse", (await lockedEl()) === null);
    // Toolbar works in cursor mode, and doesn't select what's behind it.
    await tap(`document.querySelector('[aria-label="Gallery map"]')`);
    check("toolbar Map works in cursor mode", await b.eval(`!!document.querySelector('.gallery-map')`));
    check("toolbar click didn't open an exhibit behind it", await b.eval(`!document.querySelector('dialog[open] #exhibit-title')`));
    await ESC();
    await b.sleep(400);
    check("drag mode: closing map returns to walking (no panel, no capture)", (await b.eval(`!document.querySelector('.gallery-controls, .gallery-map, .gallery-panel, dialog[open]')`)) && (await lockedEl()) === null);
    await tap(`document.querySelector('[aria-label="Browse exhibits"]')`);
    check("toolbar Exhibits works in cursor mode", await b.eval(`!!document.querySelector('dialog[open] #exhibit-title')`));
    await tap(`document.querySelector('[aria-label="Close exhibit view"]')`);
    await tap(`document.querySelector('[aria-label="Help"]')`);
    check("toolbar Help works in cursor mode", await b.eval(`!!document.querySelector('.gallery-panel')`));
    await tap(byText("/^Back to the room/"));
    await tap(`document.querySelector('[data-guide="pause"]')`);
    check("visible Pause button opens the controls", await b.eval(`!!document.querySelector('.gallery-controls')`));
    await tap(byText("/^Resume exploring$/"));
    await ESC();
    await b.sleep(300);
    check("Escape in drag mode opens the controls", await b.eval(`!!document.querySelector('.gallery-controls')`));
    // Losing focus clears held keys.
    await tap(byText("/^Resume exploring$/"));
    await key("w", "KeyW", 87, -1);
    await b.sleep(300);
    await b.eval(`window.dispatchEvent(new Event('blur'))`);
    await b.sleep(300);
    const f0 = await pos();
    await tap(byText("/^Resume exploring$/"));
    await b.sleep(700);
    const f1 = await pos();
    checkMotion("blur pauses and clears held keys", Math.hypot(f1[0] - f0[0], f1[2] - f0[2]) < 0.01);
    check("blur: walking resumes only on request", await b.eval(`!document.querySelector('.gallery-controls, .gallery-map, .gallery-panel, dialog[open]')`));
    await b.send("Input.dispatchKeyEvent", { type: "keyUp", key: "w", code: "KeyW", windowsVirtualKeyCode: 87 });

    // ---------- Once per session ----------
    await b.goto(BASE + "/gallery");
    await b.waitFor(`!!${byText("/^Start exploring$/")}`, 120000, 500);
    await tap(byText("/^Show me around$/"));
    await b.sleep(600);
    check("guide not shown again in this tab", !(await guideInfo()));
    check("Show me around starts the guided tour", await b.eval(`!!document.querySelector('.gallery-tour-bar')`));

    // ---------- Pointer lock denied ----------
    await b.send("Page.addScriptToEvaluateOnNewDocument", { source: `HTMLCanvasElement.prototype.requestPointerLock = function () { setTimeout(() => document.dispatchEvent(new Event('pointerlockerror'))); return Promise.reject(new DOMException('denied', 'NotAllowedError')); };` });
    await b.goto(BASE + "/gallery");
    await b.waitFor(`!!${byText("/^Start exploring$/")}`, 120000, 500);
    await tap(byText("/^Start exploring$/"));
    await b.sleep(600);
    check("denied lock: controls with an explanation", await b.eval(`/didn’t hand over the mouse/.test(document.querySelector('.gallery-controls__notice')?.textContent ?? '')`));
    check("denied lock: drag-to-look offered", await has("/^Use drag-to-look$/"));
    await b.shot(`${out}-d-denied.jpg`);
  } else {
    // ---------- Touch ----------
    check("touch: joystick shown", await b.eval(`!!document.querySelector('.movement-joystick') && !document.querySelector('[inert] .movement-joystick')`));
    check("touch: controls hint mentions the joystick and Pause", await b.eval(`/Joystick to walk.*Pause/.test(document.querySelector('.gallery-hint-card')?.textContent ?? '')`));
    const j = await b.eval(`(() => { const r = document.querySelector('.movement-joystick').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    const m0 = await pos();
    await b.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: j[0], y: j[1] }] });
    await b.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: j[0], y: j[1] - 40 }] });
    await b.sleep(1000);
    await b.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    const m1 = await pos();
    checkMotion("touch: joystick walks", Math.hypot(m1[0] - m0[0], m1[2] - m0[2]) > 0.3);
    await tap(`document.querySelector('[data-guide="pause"]')`);
    check("touch: Pause opens the controls", await b.eval(`!!document.querySelector('.gallery-controls')`));
    await b.shot(`${out}-m-controls.jpg`);
    await tap(`[...document.querySelectorAll('.gallery-controls button')].find(x => x.textContent.trim() === 'Map')`);
    check("touch: Map opens", await b.eval(`!!document.querySelector('.gallery-map')`));
    await tap(`document.querySelector('[aria-label="Close gallery map"]')`);
    check("touch: closing map returns to walking", await b.eval(`!document.querySelector('.gallery-controls, .gallery-map, .gallery-panel, dialog[open]')`));
  }
  if (process.env.RM) check("reduced motion: guide and controls have no animation", await b.eval(`(() => { const st = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).animationName : 'none'; }; return st('.gallery-controls') === 'none'; })()`));
  const errs = b.logs.filter((l) => /\[error\]|exception/i.test(l));
  check("no console errors", errs.length === 0, errs.slice(0, 2).join(" | ").slice(0, 300));
} catch (e) {
  aborted = e.message;
  console.log("ABORTED:", e.message);
  await b.shot(`${out}-abort.jpg`).catch(() => {});
} finally {
  writeFileSync(`${output}/browser-console.log`, b.logs.join("\n"));
  await b.close();
  finish(aborted);
}
