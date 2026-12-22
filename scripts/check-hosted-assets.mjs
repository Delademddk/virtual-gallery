// Checks that every hosted file in src/lib/hostedAssets.json is online and is
// the exact upload the code expects, without downloading it (about 1 KB per file).
//
//   npm run check:hosted-assets
//   SITE_ORIGINS=https://staging.example.org,https://example.org npm run check:hosted-assets
//
// For each file:
//   - HEAD answers 200 with the recorded size (Content-Length) and ETag;
//   - the browser may read it cross-origin from each site origin
//     (Access-Control-Allow-Origin, as the gallery fetches it with mode "cors");
//   - a 12-byte range request returns a glTF 2 header whose length matches.
//
// SITE_ORIGINS lists the origins the site is served from (staging, production).
// Without it, a neutral origin is used, which passes only for "*".
// Exits with an error if any check fails. Needs Node 18+ (global fetch).

import { readFileSync } from "node:fs";

const manifestPath = new URL("../src/lib/hostedAssets.json", import.meta.url);
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const origins = (process.env.SITE_ORIGINS || "https://ci.invalid")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
const TIMEOUT_MS = 20000;

let failures = 0;
const report = (ok, label, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "ok  " : "FAIL"}  ${label}${detail ? `  (${detail})` : ""}`);
};
const normaliseEtag = (etag) => (etag || "").replace(/^W\//, "").replace(/"/g, "");

async function request(url, init = {}) {
  return fetch(url, { redirect: "follow", signal: AbortSignal.timeout(TIMEOUT_MS), ...init });
}

// Reads only the start of a response body, then stops the download.
async function firstBytes(response, count) {
  const reader = response.body.getReader();
  const out = new Uint8Array(count);
  let filled = 0;
  while (filled < count) {
    const { value, done } = await reader.read();
    if (done) break;
    const take = Math.min(value.byteLength, count - filled);
    out.set(value.subarray(0, take), filled);
    filled += take;
  }
  await reader.cancel().catch(() => {});
  return out.subarray(0, filled);
}

async function checkAsset(name, { url, bytes, etag }) {
  console.log(`\n${name}: ${url}`);
  let head;
  try {
    head = await request(url, { method: "HEAD", headers: { Origin: origins[0] } });
  } catch (error) {
    report(false, "reachable", error.message);
    return;
  }
  report(head.status === 200, "HEAD returns 200", String(head.status));
  if (head.status !== 200) return;

  const length = Number(head.headers.get("content-length"));
  report(length === bytes, "size matches hostedAssets.json", `${length} bytes, expected ${bytes}`);
  if (etag) {
    const actual = normaliseEtag(head.headers.get("etag"));
    report(actual === etag, "ETag matches (same upload)", actual || "no ETag");
  }

  for (const origin of origins) {
    const response = await request(url, { method: "HEAD", headers: { Origin: origin } });
    const allow = response.headers.get("access-control-allow-origin");
    report(allow === "*" || allow === origin, `cross-origin read allowed for ${origin}`, allow ?? "no Access-Control-Allow-Origin");
  }

  const range = await request(url, { headers: { Range: "bytes=0-11", Origin: origins[0] } });
  const header = await firstBytes(range, 12);
  if (range.status === 206) {
    const total = Number(range.headers.get("content-range")?.split("/")[1]);
    report(total === bytes, "range request agrees on the size", String(total));
  } else {
    // A host without range support sends the whole file; this check then reads only its start.
    report(false, "range requests supported", `status ${range.status}`);
  }
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  const magic = String.fromCharCode(...header.slice(0, 4));
  report(magic === "glTF" && header.byteLength >= 8 && view.getUint32(4, true) === 2, "file starts with a glTF 2 header", magic);
  if (header.byteLength >= 12) {
    report(view.getUint32(8, true) === bytes, "glTF header length matches", String(view.getUint32(8, true)));
  }
}

for (const [name, entry] of Object.entries(manifest)) {
  await checkAsset(name, entry);
}
console.log(failures ? `\n${failures} check(s) failed.` : "\nAll hosted assets are available.");
process.exitCode = failures ? 1 : 0;
