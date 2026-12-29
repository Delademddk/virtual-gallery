// Writes .next/static/azania-offline.json after `next build` (npm "postbuild"):
// everything the offline gallery download needs to know about this build.
//
// - static: every file Next.js built for the browser (JavaScript, CSS, fonts),
//   with its size. The gallery's code, the 3D decoders (bundled into the
//   JavaScript) and the AZANIA font are all here. About 2 MB.
// - files: the size of each public/ file the gallery may load (images, texts,
//   panorama, audio). The page decides which ones go in the download, from
//   the same data it uses to show them, and looks up their sizes here.
// - model: the gallery model URL and size (src/lib/hostedAssets.json, or the
//   test fixture when NEXT_PUBLIC_GALLERY_MODEL_URL is set at build time).
// - version: changes whenever any of the above changes, so a visitor's saved
//   copy can tell that an update is available.
//
// It is written inside .next/static so that it is deployed and served exactly
// like the build's own files, at /_next/static/azania-offline.json.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const root = process.cwd();
const next = join(root, ".next");
const staticDir = join(next, "static");
const OUTPUT = "azania-offline.json";

if (!existsSync(staticDir)) {
  console.error("offline manifest: .next/static is missing; run `next build` first.");
  process.exit(1);
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const toUrl = (base, file) => `${base}/${relative(base === "/_next/static" ? staticDir : join(root, "public"), file).split(sep).join("/")}`;

const staticFiles = walk(staticDir)
  .filter((file) => !file.endsWith(".map") && !file.endsWith(OUTPUT))
  .map((file) => ({ url: toUrl("/_next/static", file), bytes: statSync(file).size }))
  .sort((a, b) => a.url.localeCompare(b.url));

// Folders (and single files) in public/ the gallery reads from.
const publicSources = [
  "images/paintings",
  "images/artifacts",
  "images/exhibit-portrait.jpg",
  // The home page's own photos (hero, interior, close-up).
  "images/hero",
  "images/gallery-interior.jpg",
  "images/exhibit-portrait-context.jpg",
  "environments/skybox",
  "arts-history",
  "audio",
  "audio/music",
  "audio/narration-levelled",
  "audio/narration-with-music",
  "favicon.ico",
];
const files = {};
for (const source of publicSources) {
  const path = join(root, "public", source);
  if (!existsSync(path)) continue;
  const list = statSync(path).isDirectory()
    ? readdirSync(path).map((name) => join(path, name)).filter((file) => statSync(file).isFile())
    : [path];
  for (const file of list) {
    if (file.split(sep).pop().startsWith(".")) continue;
    files["/" + relative(join(root, "public"), file).split(sep).join("/")] = statSync(file).size;
  }
}

const hosted = JSON.parse(readFileSync(join(root, "src/lib/hostedAssets.json"), "utf8")).gallery;
const override = process.env.NEXT_PUBLIC_GALLERY_MODEL_URL;
let model = { url: hosted.url, bytes: hosted.bytes };
if (override) {
  const local = override.startsWith("/") ? join(root, "public", override) : null;
  model = { url: override, bytes: local && existsSync(local) ? statSync(local).size : 0 };
}

const buildId = readFileSync(join(next, "BUILD_ID"), "utf8").trim();
const fingerprint = createHash("sha256")
  .update(JSON.stringify({ staticFiles, files, model }))
  .digest("hex")
  .slice(0, 12);
const manifest = {
  // The build ID alone would change on every build even when nothing did.
  version: fingerprint,
  buildId,
  generatedAt: new Date().toISOString(),
  static: staticFiles,
  files,
  model,
};
writeFileSync(join(staticDir, OUTPUT), JSON.stringify(manifest));
const total = staticFiles.reduce((sum, file) => sum + file.bytes, 0);
console.log(
  `offline manifest: version ${fingerprint}, ${staticFiles.length} build files (${(total / 1e6).toFixed(1)} MB), ${Object.keys(files).length} public files, model ${(model.bytes / 1e6).toFixed(1)} MB`,
);
