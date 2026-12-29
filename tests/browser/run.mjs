// Runs the browser suites on desktop and phone sizes against a running build.
//
//   BASE_URL=http://localhost:3000 npm run test:browser            all suites
//   BASE_URL=http://localhost:3000 npm run test:browser -- audio   one suite
//
// Build with the small fixture room so the gallery loads quickly and offline:
//   NEXT_PUBLIC_GALLERY_MODEL_URL=/models/gallery.glb npm run build && npm start
// Screenshots, browser logs and results.json go to test-results/browser/.
import { spawnSync } from "node:child_process";

const suites = ["layout", "selection", "onboarding", "audio", "playlist", "offline"];
const wanted = process.argv.slice(2).filter((name) => suites.includes(name));
const failed = [];
for (const name of wanted.length ? wanted : suites) {
  for (const mobile of ["0", "1"]) {
    const label = `${name} (${mobile === "1" ? "mobile" : "desktop"})`;
    console.log(`\n=== ${label}`);
    const run = spawnSync(process.execPath, [new URL(`./${name}.browser.mjs`, import.meta.url).pathname], {
      stdio: "inherit",
      env: { ...process.env, MOBILE: mobile },
      timeout: 10 * 60 * 1000,
    });
    if (run.status !== 0) {
      // Say why when the suite printed no summary (killed or crashed).
      if (run.error || run.signal) console.log(`${label} stopped: ${run.error?.message ?? run.signal}`);
      failed.push(label);
    }
  }
}
console.log(failed.length ? `\nFailed: ${failed.join(", ")}` : "\nAll browser suites passed.");
process.exitCode = failed.length ? 1 : 0;
