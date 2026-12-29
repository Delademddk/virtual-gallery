// Selecting exhibits in the room without a crosshair. Phones: tapping an
// exhibit opens it, while dragging or a long press (looking around) does not,
// and nothing is labelled from the centre of the view. Desktop: with a cursor,
// hovering an exhibit labels it and shows a pointer and clicking opens it;
// with mouse-look, the exhibit ahead is labelled only while it is targeted,
// and a click or Enter opens it. Run against a running build:
//   BASE_URL=http://localhost:3000 [MOBILE=1] node tests/browser/selection.browser.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { launch, softwareRendering, suite } from "./cdp.mjs";

const { base, mobile, output, check, skip, finish } = suite("selection");
const checkMotion = softwareRendering
  ? (label) => skip(label, "camera motion needs GPU rendering; run locally")
  : check;
const hook = readFileSync(new URL("./camera-hook.js", import.meta.url), "utf8");
// Standing in front of the portrait bust (see colourPools in lightingConfig.ts).
const FACING_BUST = { position: [-0.6, 1.55, 2.6], target: [-3.69, 0.8, -0.1], fov: 55 };
// Looking up at the ceiling: nothing to select.
const FACING_AWAY = { position: [-0.6, 1.55, 2.6], target: [-0.5, 4, 2.6], fov: 55 };
const BUST = [-3.69, 1.25, -0.1];

const button = (re) =>
  `[...document.querySelectorAll('button, a')].find(x => (${re}.test(x.textContent.trim()) || ${re}.test(x.getAttribute('aria-label') ?? '')) && x.getClientRects().length > 0 && !x.closest('[inert]'))`;
const dialogOpen = `!!document.querySelector('dialog.exhibit-view[open]')`;
const label = `document.querySelector('.exhibit-hover-hint')?.textContent ?? ''`;

let aborted = null;
const b = await launch();
try {
  if (mobile) await b.viewport(390, 844, 3, true);
  else await b.viewport(1280, 800, 1);
  await b.send("Page.addScriptToEvaluateOnNewDocument", { source: hook });
  await b.goto(base + "/gallery");
  await b.eval(`sessionStorage.setItem("azania:gallery-guide:v1", "seen"); sessionStorage.setItem("azania:control-hint:v1", "done")`);
  await b.goto(base + "/gallery");
  await b.waitFor(`${button("/^Start exploring$/")}?.disabled === false`, 180000, 500);
  // CI uses a small fixture room without the portrait bust: the checks that
  // aim at it are skipped there (they run against the full gallery model).
  const hasBust = await b.eval(`window.__cap.scenes.some((scene) => !!scene.getObjectByName('African_bust'))`);
  const checkBust = hasBust
    ? check
    : (label) => skip(label, "this room has no portrait bust (CI fixture); run against the full gallery model");

  const pose = (p) => b.eval(`window.__cap.pose = ${p ? JSON.stringify(p) : "null"}`);
  /** The bust's position on screen (CSS px), from the pinned camera. */
  const bustOnScreen = () =>
    b.eval(`(() => { const c = window.__cap.camera; const v = new c.position.constructor(${BUST.join(",")}).project(c); const r = document.querySelector('.gallery-canvas canvas').getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; })()`);
  // Each touch carries the time the finger did it, as on a touch screen.
  // Without it Chrome stamps the time it handled the event, which lags while
  // the 3D view is busy drawing: a quick tap then looked like a 0.5–1.2 s
  // press (a long press, so ignored). Measured: 21/30 taps opened without
  // timestamps, 30/30 with them (29 Dec 2026).
  const touch = async (points) => {
    let at = Date.now() / 1000;
    for (const [type, x, y, wait] of points) {
      await b.send("Input.dispatchTouchEvent", { type, timestamp: at, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      if (wait) {
        await b.sleep(wait);
        at += wait / 1000;
      }
    }
  };
  const mouse = (type, x, y, buttons = 0) =>
    b.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: type === "mouseMoved" ? 0 : 1 });
  const closeExhibit = async () => {
    await b.eval(`document.querySelector('dialog[open] .exhibit-close')?.click()`);
    await b.waitFor(`!${dialogOpen}`, 5000);
    await b.sleep(400);
  };
  const tapButton = async (expr) => {
    const p = await b.eval(`(() => { const r = (${expr}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    if (mobile) await touch([["touchStart", p[0], p[1]], ["touchEnd", p[0], p[1], 400]]);
    else {
      await b.click(p[0], p[1]);
      await b.sleep(400);
    }
  };

  if (mobile) {
    await tapButton(button("/^Start exploring$/"));
    await b.sleep(1500);
    check("no crosshair", await b.eval(`!document.querySelector('.gallery-crosshair') && ![...document.querySelectorAll('.gallery-page *')].some(e => e.children.length === 0 && e.textContent.trim() === '+' && e.getClientRects().length)`));
    await pose(FACING_BUST);
    await b.sleep(1500);
    const [x, y] = await bustOnScreen();
    checkBust("bust is on screen for the test", x > 40 && x < 350 && y > 120 && y < 700, `${Math.round(x)}, ${Math.round(y)}`);
    check("touch: nothing labelled from the centre of the view", (await b.eval(label)) === "");
    await b.shot(`${output}/1-walking-no-crosshair.jpg`);

    // Dragging across the bust is looking around.
    await touch([["touchStart", x, y, 50], ["touchMove", x + 20, y, 50], ["touchMove", x + 60, y + 10, 50], ["touchEnd", x + 60, y + 10, 600]]);
    checkBust("touch: dragging from an exhibit doesn't open it", !(await b.eval(dialogOpen)));
    // Holding a finger still for a while is not a tap.
    await touch([["touchStart", x, y, 800], ["touchEnd", x, y, 600]]);
    checkBust("touch: a long press doesn't open it", !(await b.eval(dialogOpen)));
    // A real tap with a little finger wobble opens it.
    await touch([["touchStart", x, y, 60], ["touchMove", x + 4, y + 3, 40], ["touchEnd", x + 4, y + 3]]);
    await b.waitFor(dialogOpen, 5000).catch(() => {});
    const title = await b.eval(`document.querySelector('dialog[open] #exhibit-title')?.textContent ?? ''`);
    const state = title ? "" : await b.eval(`JSON.stringify({ controls: !!document.querySelector('.gallery-controls'), panel: !!document.querySelector('.gallery-panel, .gallery-map'), hint: !!document.querySelector('.gallery-hint-card'), notice: document.querySelector('.gallery-notice')?.textContent ?? null, bust: ${JSON.stringify([x, y])} })`);
    checkBust("touch: tapping the exhibit itself opens it", /bust/i.test(title), title || state);
    await b.shot(`${output}/2-tapped.jpg`);
    await closeExhibit();
    // Tapping empty floor opens nothing.
    await touch([["touchStart", 195, 780, 60], ["touchEnd", 195, 780, 600]]);
    check("touch: tapping empty floor opens nothing", !(await b.eval(dialogOpen)));

    // Walking still works.
    await pose(null);
    await b.sleep(300);
    const p0 = await b.eval(`window.__cap.camera.position.toArray()`);
    const j = await b.eval(`(() => { const r = document.querySelector('.movement-joystick').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    await touch([["touchStart", j[0], j[1], 50], ["touchMove", j[0], j[1] - 40, 1200], ["touchEnd", j[0], j[1] - 40, 300]]);
    const p1 = await b.eval(`window.__cap.camera.position.toArray()`);
    checkMotion("touch: joystick still walks", Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) > 0.3);
  } else {
    // ---------- Cursor (drag-to-look) ----------
    await b.eval(`${button("/^Use drag-to-look$/")}.click()`);
    await b.sleep(1500);
    check("no crosshair", await b.eval(`!document.querySelector('.gallery-crosshair') && ![...document.querySelectorAll('.gallery-page *')].some(e => e.children.length === 0 && e.textContent.trim() === '+' && e.getClientRects().length)`));
    check("drag-to-look: the cursor stays visible (not captured)", await b.eval(`document.pointerLockElement === null && getComputedStyle(document.querySelector('.gallery-canvas canvas')).cursor !== 'none'`));
    await pose(FACING_BUST);
    await b.sleep(1200);
    const [x, y] = await bustOnScreen();
    await mouse("mouseMoved", 100, 700);
    await b.sleep(600);
    check("cursor off the exhibit: no label, normal cursor", (await b.eval(label)) === "" && (await b.eval(`document.querySelector('.gallery-canvas canvas').style.cursor`)) === "");
    await mouse("mouseMoved", x, y);
    await b.waitFor(`/bust/i.test(${label})`, 5000).catch(() => {});
    checkBust("hovering the exhibit labels it", /bust/i.test(await b.eval(label)), await b.eval(label));
    checkBust("hovering the exhibit shows a pointer cursor", (await b.eval(`document.querySelector('.gallery-canvas canvas').style.cursor`)) === "pointer");
    await b.shot(`${output}/1-cursor-hover.jpg`);
    // Dragging from the exhibit doesn't open it.
    await mouse("mousePressed", x, y, 1);
    for (let i = 1; i <= 6; i++) await mouse("mouseMoved", x + i * 10, y, 1);
    await mouse("mouseReleased", x + 60, y);
    await b.sleep(600);
    checkBust("drag starting on the exhibit doesn't open it", !(await b.eval(dialogOpen)));
    await mouse("mouseMoved", x, y);
    await b.sleep(400);
    await b.click(x, y);
    await b.waitFor(dialogOpen, 5000).catch(() => {});
    checkBust("clicking the exhibit opens it", /bust/i.test(await b.eval(`document.querySelector('dialog[open] #exhibit-title')?.textContent ?? ''`)));
    await closeExhibit();
    check("menus: Map opens with the cursor visible", await (async () => {
      await tapButton(`document.querySelector('[aria-label="Gallery map"]')`);
      const ok = await b.eval(`!!document.querySelector('.gallery-map') && document.pointerLockElement === null`);
      await b.eval(`document.querySelector('[aria-label="Close gallery map"]').click()`);
      await b.sleep(400);
      return ok;
    })());

    // ---------- Mouse-look (pointer lock) ----------
    await pose(null);
    await b.goto(base + "/gallery");
    await b.waitFor(`${button("/^Start exploring$/")}?.disabled === false`, 180000, 500);
    await tapButton(button("/^Start exploring$/"));
    await b.waitFor(`document.pointerLockElement?.tagName === 'CANVAS'`, 5000).catch(() => {});
    const locked = await b.eval(`document.pointerLockElement?.tagName === 'CANVAS'`);
    check("mouse-look captures the mouse", locked);
    if (locked) {
      await pose(FACING_AWAY);
      await b.sleep(800);
      const away = await b.eval(label);
      check("mouse-look: no label when nothing is targeted", away === "", away);
      await pose({ ...FACING_BUST, target: BUST });
      await b.waitFor(`/bust/i.test(${label})`, 5000).catch(() => {});
      checkBust("mouse-look: the targeted exhibit is labelled", /bust/i.test(await b.eval(label)), await b.eval(label));
      checkBust("mouse-look: label says how to open it", /click or press Enter/.test(await b.eval(label)));
      await b.shot(`${output}/2-mouse-look-target.jpg`);
      await b.click(640, 400);
      await b.waitFor(dialogOpen, 5000).catch(() => {});
      checkBust("mouse-look: clicking opens the targeted exhibit", /bust/i.test(await b.eval(`document.querySelector('dialog[open] #exhibit-title')?.textContent ?? ''`)));
      checkBust("exhibit view: the mouse is released (cursor visible)", await b.eval(`document.pointerLockElement === null`));
      await closeExhibit();
      // Keyboard: walking resumes with a visible cursor; Enter opens what is ahead.
      await b.eval(`document.querySelector('.gallery-canvas canvas').focus()`);
      if (await b.eval(`!!${button("/^Resume exploring$/")}`)) await b.eval(`${button("/^Resume exploring$/")}.click()`);
      await b.sleep(800);
      await b.waitFor(`/bust/i.test(${label})`, 5000).catch(() => {});
      for (const type of ["keyDown", "keyUp"]) await b.send("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
      await b.waitFor(dialogOpen, 5000).catch(() => {});
      checkBust("keyboard: Enter opens the exhibit ahead", await b.eval(dialogOpen));
      await closeExhibit();
    }
    // Walking still works.
    await pose(null);
    await b.eval(`document.exitPointerLock?.()`);
    await b.sleep(300);
    if (await b.eval(`!!${button("/^Resume exploring$/")}`)) await b.eval(`${button("/^Resume exploring$/")}.click()`);
    await b.sleep(500);
    const p0 = await b.eval(`window.__cap.camera.position.toArray()`);
    await b.send("Input.dispatchKeyEvent", { type: "keyDown", key: "w", code: "KeyW", windowsVirtualKeyCode: 87 });
    await b.sleep(1200);
    await b.send("Input.dispatchKeyEvent", { type: "keyUp", key: "w", code: "KeyW", windowsVirtualKeyCode: 87 });
    const p1 = await b.eval(`window.__cap.camera.position.toArray()`);
    checkMotion("keyboard walking still works", Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) > 0.3);
  }
  // Exhibits button and navigation inside the exhibit view.
  await b.eval(`document.exitPointerLock?.()`);
  await b.sleep(300);
  await tapButton(`document.querySelector('[aria-label="Browse exhibits"]')`);
  await b.waitFor(dialogOpen, 5000);
  const first = await b.eval(`document.querySelector('dialog[open] #exhibit-title').textContent`);
  await b.eval(`[...document.querySelectorAll('dialog[open] button')].find(x => /^Next ·/.test(x.textContent.trim())).click()`);
  await b.sleep(400);
  const second = await b.eval(`document.querySelector('dialog[open] #exhibit-title').textContent`);
  check("Exhibits button and Next still navigate", first !== second, `${first} → ${second}`);
  await closeExhibit();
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
