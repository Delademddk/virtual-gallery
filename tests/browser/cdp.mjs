// Minimal Chrome DevTools Protocol driver for the browser tests (no dependencies).
// Needs Node 22+ (global WebSocket) and Google Chrome or Chromium.
//
//   CHROME_PATH   path to the browser (default: Chrome on macOS, or the first of
//                 google-chrome / google-chrome-stable / chromium on PATH)
//   BROWSER_GL    "gpu" or "software" (default: software on Linux, gpu elsewhere).
//                 Software rendering (SwiftShader) is what CI runners have.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const mac = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  if (process.platform === "darwin" && existsSync(mac)) return mac;
  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    try {
      return execFileSync("which", [name], { encoding: "utf8" }).trim();
    } catch {
      // try the next name
    }
  }
  throw new Error("Chrome not found: set CHROME_PATH.");
}

/** True when WebGL is rendered in software (CI runners have no GPU): a few frames per second at most. */
export const softwareRendering = (process.env.BROWSER_GL ?? (process.platform === "linux" ? "software" : "gpu")) === "software";

/**
 * `profile`: a Chrome profile folder to reuse (kept on close), so a test can
 * quit the browser and open it again with the same saved site data.
 */
export async function launch({ headless = true, extra = [], profile: reuse = null } = {}) {
  const profile = reuse ?? mkdtempSync(join(tmpdir(), "azania-chrome-"));
  const software = softwareRendering;
  const args = [
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--autoplay-policy=user-gesture-required",
    "--window-size=1440,900",
    ...(headless ? ["--headless=new"] : []),
    ...(software ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : []),
    // GitHub's Ubuntu 24.04 runners block Chrome's user-namespace sandbox.
    ...(process.env.CI && process.platform === "linux" ? ["--no-sandbox"] : []),
    // Report a mouse, as on a desktop. Headless Chrome on a machine without one
    // (CI) reports "(pointer: none)", which hides the mouse-look options; the
    // phone tests still switch to touch with Emulation.setTouchEmulationEnabled.
    "--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2",
    ...extra,
    "about:blank",
  ];
  // Chrome writes the port it chose to DevToolsActivePort. The first start on a
  // fresh CI runner can be slow, so wait up to a minute and try twice.
  let proc;
  let port;
  let stderr = "";
  for (let attempt = 1; attempt <= 2 && !port; attempt++) {
    // A reused profile still holds the last run's port: forget it.
    rmSync(join(profile, "DevToolsActivePort"), { force: true });
    stderr = "";
    proc = spawn(findChrome(), args, { stdio: ["ignore", "ignore", "pipe"] });
    proc.stderr.on("data", (chunk) => {
      stderr = (stderr + chunk).slice(-4000);
    });
    for (let i = 0; i < 600 && !port && proc.exitCode === null; i++) {
      try {
        port = Number(readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]);
      } catch {
        await sleep(100);
      }
    }
    if (!port) {
      proc.kill();
      await sleep(500);
      console.log(`Chrome did not start (attempt ${attempt}, exit code ${proc.exitCode}).`);
    }
  }
  if (!port) throw new Error(`Chrome did not start. Last output:\n${stderr}`);
  let targets = [];
  for (let i = 0; i < 50; i++) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      if (targets.some((t) => t.type === "page")) break;
    } catch {
      // not ready yet
    }
    await sleep(200);
  }
  const page = targets.find((t) => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    } else if (msg.method) listeners.forEach((listener) => listener(msg));
  };
  // If Chrome goes away (a crash, or killed), fail whatever is waiting on it
  // instead of hanging the run forever.
  let gone = null;
  const failAll = (reason) => {
    gone ??= reason;
    for (const { reject } of pending.values()) reject(new Error(gone));
    pending.clear();
  };
  ws.onclose = () => failAll("Chrome's DevTools connection closed");
  proc.on("exit", (code, signal) => failAll(`Chrome exited (code ${code}, signal ${signal})`));
  const COMMAND_TIMEOUT = 3 * 60 * 1000;
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      if (gone) return reject(new Error(gone));
      const n = ++id;
      const timer = setTimeout(() => {
        if (!pending.delete(n)) return;
        reject(new Error(`${method}: no answer from Chrome after ${COMMAND_TIMEOUT / 1000} s`));
      }, COMMAND_TIMEOUT);
      timer.unref?.();
      pending.set(n, {
        resolve: (value) => (clearTimeout(timer), resolve(value)),
        reject: (error) => (clearTimeout(timer), reject(error)),
      });
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  const logs = [];
  listeners.push((m) => {
    if (m.method === "Runtime.consoleAPICalled")
      logs.push(`[${m.params.type}] ` + m.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
    if (m.method === "Runtime.exceptionThrown")
      logs.push("[exception] " + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text));
  });
  await send("Page.enable");
  // Give the tab window focus, as a visitor's tab would have (pointer lock
  // is refused for an unfocused page).
  await send("Page.bringToFront");
  await send("Runtime.enable");

  const api = {
    send,
    logs,
    sleep,
    on: (fn) => listeners.push(fn),
    async eval(expression) {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    },
    async waitFor(expression, timeout = 60000, step = 250) {
      const start = Date.now();
      while (Date.now() - start < timeout) {
        try {
          if (await api.eval(expression)) return true;
        } catch {
          // page may be navigating
        }
        await sleep(step);
      }
      throw new Error("timeout waiting for: " + expression);
    },
    async viewport(width, height, scale = 1, mobile = false) {
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile });
      await send("Emulation.setTouchEmulationEnabled", mobile ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
    },
    async goto(url) {
      await send("Page.navigate", { url });
      await api.waitFor("document.readyState === 'complete'", 60000);
    },
    async shot(path) {
      mkdirSync(dirname(path), { recursive: true });
      const r = await send("Page.captureScreenshot", { format: "jpeg", quality: 85 });
      writeFileSync(path, Buffer.from(r.data, "base64"));
      return path;
    },
    async click(x, y) {
      for (const type of ["mousePressed", "mouseReleased"])
        await send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
    },
    async close() {
      try {
        ws.close();
      } catch {
        // already closed
      }
      // Wait for Chrome to exit before deleting its profile (it keeps writing
      // to it while shutting down), and never let cleanup fail a test run.
      const exited = new Promise((resolve) => (proc.exitCode !== null ? resolve() : proc.once("exit", resolve)));
      proc.kill();
      await Promise.race([exited, sleep(5000)]);
      if (proc.exitCode === null) proc.kill("SIGKILL");
      if (reuse) return;
      try {
        rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch (error) {
        console.log(`Could not remove the temporary Chrome profile: ${error.message}`);
      }
    },
  };
  return api;
}

/** Shared bookkeeping for a test file: PASS/FAIL lines, an exit code and an output folder. */
export function suite(name) {
  const mobile = process.env.MOBILE === "1";
  const results = [];
  const output = join(process.env.BROWSER_TEST_OUTPUT ?? "test-results/browser", `${name}-${mobile ? "mobile" : "desktop"}`);
  mkdirSync(output, { recursive: true });
  return {
    base: (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
    mobile,
    output,
    check(label, ok, detail = "") {
      results.push({ label, ok: !!ok, detail });
      console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? "  — " + detail : ""}`);
    },
    /** Records a check that could not run here; it is neither a pass nor a failure. */
    skip(label, reason) {
      results.push({ label, ok: true, skipped: reason });
      console.log(`SKIP  ${label}  — ${reason}`);
    },
    finish(aborted) {
      const failed = results.filter((r) => !r.ok).length;
      const skipped = results.filter((r) => r.skipped).length;
      const ran = results.length - skipped;
      console.log(`\n${name} (${mobile ? "mobile" : "desktop"}): ${ran - failed}/${ran} passed${skipped ? `, ${skipped} skipped` : ""}${aborted ? ", ABORTED" : ""}`);
      writeFileSync(join(output, "results.json"), JSON.stringify({ aborted: aborted ?? null, results }, null, 2));
      if (failed || aborted) process.exitCode = 1;
    },
  };
}
