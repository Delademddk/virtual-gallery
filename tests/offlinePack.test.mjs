// Offline download: complete-or-nothing, resumable, safe updates, storage limits.
import test from "node:test";
import assert from "node:assert/strict";
import {
  downloadPack,
  findOfflineModel,
  INDEX_CACHE,
  OfflineDownloadError,
  OfflineStorageError,
  planPack,
  POINTER_URL,
  readPackStatus,
  removePack,
} from "../src/lib/offlinePack.ts";

const ORIGIN = "https://azania.test";
const key = (input) => new URL(input instanceof Request ? input.url : String(input), ORIGIN).href;

class MemoryCache {
  entries = new Map();
  putError = null;
  async match(input) {
    return this.entries.get(key(input))?.clone();
  }
  async put(input, response) {
    if (this.putError) throw this.putError;
    this.entries.set(key(input), response.clone());
  }
  async delete(input) {
    return this.entries.delete(key(input));
  }
  async keys() {
    return [...this.entries.keys()].map((url) => new Request(url));
  }
}

class MemoryCaches {
  map = new Map();
  async open(name) {
    if (!this.map.has(name)) this.map.set(name, new MemoryCache());
    return this.map.get(name);
  }
  async keys() {
    return [...this.map.keys()];
  }
  async delete(name) {
    return this.map.delete(name);
  }
}

function manifest(version = "v1", overrides = {}) {
  return {
    version,
    buildId: "b",
    static: [
      { url: "/_next/static/chunks/app.js", bytes: 10 },
      { url: "/_next/static/media/font.ttf", bytes: 20 },
    ],
    files: {
      "/images/paintings/Mansa Musa.jpg": 30,
      "/arts-history/mansa-musa.txt": 5,
      "/audio/narration-levelled/a.m4a": 40,
      "/audio/music/drone.mp3": 50,
    },
    model: { url: "https://assets.test/gallery.glb", bytes: 60 },
    ...overrides,
  };
}

const selection = {
  documents: ["/gallery"],
  art: ["/images/paintings/Mansa%20Musa.jpg?v=1", "/arts-history/mansa-musa.txt?v=1"],
  narration: ["/audio/narration-levelled/a.m4a?v=1"],
  music: [
    { id: "drone", url: "/audio/music/drone.mp3?v=1" },
    { id: "other", url: "/audio/music/other.mp3?v=1" },
  ],
  includeNarration: true,
  musicIds: ["drone"],
};

/** A server: each URL returns `bytes` bytes. Records requests; can fail. */
function server(sizes, { failOn = null, html = "<html></html>" } = {}) {
  const requests = [];
  const fetchImpl = async (input) => {
    const url = String(input);
    requests.push(url);
    if (failOn && url.includes(failOn)) throw new TypeError("Failed to fetch");
    if (url === "/gallery") return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
    const path = decodeURI(new URL(url, ORIGIN).pathname);
    const size = sizes[url] ?? sizes[path];
    if (size === undefined) return new Response("missing", { status: 404 });
    return new Response(new Uint8Array(size), { headers: { "content-type": "application/octet-stream" } });
  };
  return { fetchImpl, requests };
}

function sizesFor(m) {
  return {
    ...Object.fromEntries(m.static.map((f) => [f.url, f.bytes])),
    ...m.files,
    [m.model.url]: m.model.bytes,
  };
}

const includes = { narration: true, music: ["drone"] };

test("the plan contains pages, build files, model, art and the chosen audio, with sizes", () => {
  const plan = planPack(manifest(), selection);
  const urls = plan.items.map((item) => item.url);
  assert.ok(urls.includes("/gallery"));
  assert.ok(urls.includes("/_next/static/media/font.ttf"), "fonts");
  assert.ok(urls.includes("https://assets.test/gallery.glb"), "external model");
  assert.ok(urls.includes("/audio/music/drone.mp3?v=1"));
  assert.ok(!urls.includes("/audio/music/other.mp3?v=1"), "only the selected track");
  assert.equal(plan.bytesByGroup.art, 35, "sizes looked up by decoded path");
  assert.equal(plan.bytesByGroup.model, 60);
  const lean = planPack(manifest(), { ...selection, includeNarration: false, musicIds: [] });
  assert.equal(lean.bytesByGroup.narration + lean.bytesByGroup.music, 0);
  assert.ok(lean.totalBytes < plan.totalBytes);
});

test("choosing the playlist for offline use includes all of its tracks in the size", () => {
  const m = manifest("v1", {
    files: { ...manifest().files, "/audio/music/other.mp3": 70 },
  });
  const one = planPack(m, selection);
  const playlist = planPack(m, { ...selection, musicIds: ["drone", "other"] });
  const urls = playlist.items.map((item) => item.url);
  assert.ok(urls.includes("/audio/music/drone.mp3?v=1") && urls.includes("/audio/music/other.mp3?v=1"));
  assert.equal(playlist.bytesByGroup.music, 50 + 70);
  assert.equal(playlist.totalBytes - one.totalBytes, 70);
});

test("a complete download is reported available only after every file is stored", async () => {
  const caches = new MemoryCaches();
  const m = manifest();
  const plan = planPack(m, selection);
  assert.equal((await readPackStatus(caches, m)).state, "none");
  const { fetchImpl } = server(sizesFor(m));
  const phases = [];
  let lastDone = 0;
  const pointer = await downloadPack(plan, { fetch: fetchImpl, caches }, {
    includes,
    onProgress: (p) => {
      phases.push(p.phase);
      assert.ok(p.doneBytes >= lastDone, "progress never goes backwards");
      lastDone = p.doneBytes;
    },
  });
  assert.equal(phases.at(-1), "complete");
  assert.ok(phases.indexOf("verifying") > phases.indexOf("downloading"));
  const status = await readPackStatus(caches, m);
  assert.equal(status.state, "available");
  assert.equal(status.updateAvailable, false);
  assert.equal(pointer.urls.length, plan.items.length);
  const model = await findOfflineModel(caches, m.model.url);
  assert.equal((await model.arrayBuffer()).byteLength, 60, "the model can be read back offline");
});

test("an interrupted download is never available; Retry resumes without re-downloading", async () => {
  const caches = new MemoryCaches();
  const m = manifest();
  const plan = planPack(m, selection);
  const broken = server(sizesFor(m), { failOn: "drone.mp3" });
  await assert.rejects(
    downloadPack(plan, { fetch: broken.fetchImpl, caches }, { includes }),
    OfflineDownloadError,
  );
  const partial = await readPackStatus(caches, m);
  assert.equal(partial.state, "partial");
  assert.ok(partial.savedFiles > 0);
  assert.equal(await findOfflineModel(caches, m.model.url), undefined, "not served while incomplete");

  const fixed = server(sizesFor(m));
  await downloadPack(plan, { fetch: fixed.fetchImpl, caches }, { includes });
  assert.deepEqual(
    fixed.requests.filter((url) => url !== "/gallery"),
    ["/audio/music/drone.mp3?v=1"],
    "only the missing file is fetched again (pages always refresh)",
  );
  assert.equal((await readPackStatus(caches, m)).state, "available");
});

test("a file of the wrong size (site updated mid-download) stops the download", async () => {
  const caches = new MemoryCaches();
  const m = manifest();
  const sizes = { ...sizesFor(m), "/_next/static/chunks/app.js": 11 };
  await assert.rejects(
    downloadPack(planPack(m, selection), { fetch: server(sizes).fetchImpl, caches }, { includes }),
    /not the expected file/,
  );
  assert.notEqual((await readPackStatus(caches, m)).state, "available");
});

test("not enough storage: refused before downloading, with the numbers", async () => {
  const caches = new MemoryCaches();
  const m = manifest();
  const { fetchImpl, requests } = server(sizesFor(m));
  const storage = { estimate: async () => ({ quota: 10_000_000, usage: 9_999_000 }), persist: async () => false, persisted: async () => false };
  await assert.rejects(
    downloadPack(planPack(m, selection), { fetch: fetchImpl, caches, storage }, { includes }),
    (error) => error instanceof OfflineStorageError && error.availableBytes === 1000 && error.neededBytes > 0,
  );
  assert.equal(requests.length, 0);
});

test("the disk filling up mid-download is reported as a storage problem", async () => {
  const caches = new MemoryCaches();
  const m = manifest();
  const plan = planPack(m, selection);
  const target = await caches.open(`azania-offline-${plan.version}`);
  target.putError = new DOMException("full", "QuotaExceededError");
  await assert.rejects(
    downloadPack(plan, { fetch: server(sizesFor(m)).fetchImpl, caches }, { includes }),
    OfflineStorageError,
  );
  assert.notEqual((await readPackStatus(caches, m)).state, "available");
});

test("updates: the old copy keeps working until the new one is complete, then is replaced", async () => {
  const caches = new MemoryCaches();
  const v1 = manifest("v1");
  await downloadPack(planPack(v1, selection), { fetch: server(sizesFor(v1)).fetchImpl, caches }, { includes });
  const v2 = manifest("v2", { static: [...v1.static.slice(1), { url: "/_next/static/chunks/app-2.js", bytes: 12 }] });
  assert.equal((await readPackStatus(caches, v2)).updateAvailable, true);

  // A failed update leaves v1 fully usable.
  const failing = server(sizesFor(v2), { failOn: "app-2.js" });
  await assert.rejects(downloadPack(planPack(v2, selection), { fetch: failing.fetchImpl, caches }, { includes }));
  const during = await readPackStatus(caches, v2);
  assert.equal(during.state, "available");
  assert.equal(during.pointer.version, "v1");
  assert.ok(await findOfflineModel(caches, v1.model.url));

  // Retrying copies unchanged files from v1 instead of downloading them:
  // only the new file comes from the network.
  const ok = server(sizesFor(v2));
  await downloadPack(planPack(v2, selection), { fetch: ok.fetchImpl, caches }, { includes });
  assert.deepEqual(ok.requests.filter((url) => url !== "/gallery"), ["/_next/static/chunks/app-2.js"]);
  const after = await readPackStatus(caches, v2);
  assert.equal(after.pointer.version, "v2");
  assert.equal(after.updateAvailable, false);
  assert.ok(!(await caches.keys()).includes("azania-offline-v1"), "old copy deleted");
});

test("the model already in memory or in the 7-day cache is reused, then the duplicate is removed", async () => {
  const caches = new MemoryCaches();
  const m = manifest();
  const modelCache = await caches.open("azania-gallery-glb-v1");
  await modelCache.put(m.model.url, new Response(new Uint8Array(60)));
  const { fetchImpl, requests } = server(sizesFor(m));
  await downloadPack(planPack(m, selection), { fetch: fetchImpl, caches, modelCacheName: "azania-gallery-glb-v1" }, { includes });
  assert.ok(!requests.includes(m.model.url), "model not downloaded twice");
  assert.equal(await modelCache.match(m.model.url), undefined, "duplicate removed");
});

test("files cleared by the browser make the copy damaged, not available", async () => {
  const caches = new MemoryCaches();
  const m = manifest();
  const pointer = await downloadPack(planPack(m, selection), { fetch: server(sizesFor(m)).fetchImpl, caches }, { includes });
  (await caches.open(pointer.cacheName)).delete("/_next/static/chunks/app.js");
  const status = await readPackStatus(caches, m);
  assert.equal(status.state, "damaged");
  assert.equal(status.missing, 1);
});

test("offline (no manifest) still reports the saved copy; Remove deletes everything", async () => {
  const caches = new MemoryCaches();
  const m = manifest();
  await downloadPack(planPack(m, selection), { fetch: server(sizesFor(m)).fetchImpl, caches }, { includes });
  const offline = await readPackStatus(caches, null);
  assert.equal(offline.state, "available");
  assert.equal(offline.updateAvailable, false);
  await removePack(caches);
  assert.equal((await readPackStatus(caches, m)).state, "none");
  assert.deepEqual(await caches.keys(), []);
  assert.equal(await (await caches.open(INDEX_CACHE)).match(POINTER_URL), undefined);
});
