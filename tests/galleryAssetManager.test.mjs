import test from "node:test";
import assert from "node:assert/strict";
import { GalleryAssetManager } from "../src/lib/galleryAssetManager.ts";

const CACHED_AT = "x-azania-gallery-cached-at";

function glb(payloadBytes = 0) {
  const bytes = new Uint8Array(12 + payloadBytes);
  bytes.set([0x67, 0x6c, 0x54, 0x46]);
  const view = new DataView(bytes.buffer);
  view.setUint32(4, 2, true);
  view.setUint32(8, bytes.byteLength, true);
  return bytes;
}

function glbResponse({ payloadBytes = 0, cachedAt, status = 200 } = {}) {
  const bytes = glb(payloadBytes);
  const headers = new Headers({
    "content-length": String(bytes.byteLength),
    "content-type": "model/gltf-binary",
  });
  if (cachedAt !== undefined) headers.set(CACHED_AT, String(cachedAt));
  return new Response(bytes, { status, headers });
}

function cacheKey(input) {
  if (input instanceof Request) return input.url;
  return new URL(String(input)).href;
}

class MemoryCache {
  entries = new Map();
  matchError = null;
  putError = null;

  async match(input) {
    if (this.matchError) throw this.matchError;
    return this.entries.get(cacheKey(input))?.clone();
  }

  async put(input, response) {
    if (this.putError) throw this.putError;
    this.entries.set(cacheKey(input), response.clone());
  }

  async delete(input) {
    return this.entries.delete(cacheKey(input));
  }

  async keys() {
    return [...this.entries.keys()].map((url) => new Request(url));
  }
}

class MemoryCacheStorage {
  cache = new MemoryCache();
  openError = null;

  async open() {
    if (this.openError) throw this.openError;
    return this.cache;
  }
}

function createManager({
  url = "https://assets.example/models/gallery.glb",
  fetchImpl,
  storage,
  now = () => 1_000,
} = {}) {
  let objectUrl = 0;
  const revoked = [];
  const manager = new GalleryAssetManager({
    modelUrl: url,
    fetchImpl:
      fetchImpl ??
      (async () => {
        return glbResponse();
      }),
    getCacheStorage: () => storage,
    createObjectURL: () => `blob:gallery-${++objectUrl}`,
    revokeObjectURL: (value) => revoked.push(value),
    now,
  });
  return { manager, revoked };
}

test("concurrent consumers share one request and loading state", async () => {
  let resolveFetch;
  let fetches = 0;
  const phases = [];
  const fetchImpl = () => {
    fetches += 1;
    return new Promise((resolve) => {
      resolveFetch = resolve;
    });
  };
  const { manager } = createManager({ fetchImpl });
  manager.subscribe(() => phases.push(manager.getSnapshot().phase));

  const first = manager.load();
  const second = manager.load();
  assert.strictEqual(first, second);
  await new Promise((resolve) => setImmediate(resolve));
  resolveFetch(glbResponse({ payloadBytes: 8 }));
  const [one, two] = await Promise.all([first, second]);

  assert.strictEqual(one, two);
  assert.equal(fetches, 1);
  assert.equal(manager.getSnapshot().networkRequestCount, 1);
  assert.equal(manager.getSnapshot().phase, "ready");
  assert.ok(phases.includes("checking-cache"));
  assert.ok(phases.includes("downloading"));
  assert.ok(phases.includes("preparing"));
  assert.ok(phases.includes("ready"));
});

test("completed downloads are reused in memory", async () => {
  let fetches = 0;
  const { manager } = createManager({
    fetchImpl: async () => {
      fetches += 1;
      return glbResponse();
    },
  });
  const first = await manager.load();
  const second = await manager.load();
  assert.strictEqual(first, second);
  assert.equal(fetches, 1);
});

test("fresh persistent cache hits avoid the network", async () => {
  const storage = new MemoryCacheStorage();
  const url = "https://assets.example/models/gallery.glb";
  storage.cache.entries.set(
    url,
    glbResponse({ payloadBytes: 4, cachedAt: 1_000 }),
  );
  let fetches = 0;
  const { manager } = createManager({
    url,
    storage,
    fetchImpl: async () => {
      fetches += 1;
      return glbResponse();
    },
  });

  const resource = await manager.load();
  assert.equal(resource.source, "persistent-cache");
  assert.equal(fetches, 0);
  assert.equal(manager.getSnapshot().networkRequestCount, 0);
});

test("cache misses download and persist the complete GLB", async () => {
  const storage = new MemoryCacheStorage();
  const url = "https://assets.example/models/gallery.glb";
  const { manager } = createManager({ url, storage });

  await manager.load();
  await manager.whenPersistenceSettles();
  const saved = await storage.cache.match(url);
  assert.ok(saved);
  assert.equal((await saved.blob()).size, 12);
  assert.equal(saved.headers.get(CACHED_AT), "1000");
});

test("cache read and write failures fall back without breaking loading", async () => {
  const readFailure = new MemoryCacheStorage();
  readFailure.cache.matchError = new Error("private mode");
  const first = createManager({ storage: readFailure }).manager;
  assert.equal((await first.load()).source, "network");

  const writeFailure = new MemoryCacheStorage();
  writeFailure.cache.putError = new Error("quota exceeded");
  const second = createManager({ storage: writeFailure }).manager;
  assert.equal((await second.load()).source, "network");
  await second.whenPersistenceSettles();
  assert.equal(second.getSnapshot().phase, "ready");
});

test("invalid HTTP responses fail without caching", async () => {
  const storage = new MemoryCacheStorage();
  const { manager } = createManager({
    storage,
    fetchImpl: async () => new Response("missing", { status: 404 }),
  });
  await assert.rejects(manager.load(), /failed \(404\)/);
  assert.equal(manager.getSnapshot().phase, "error");
  assert.equal(storage.cache.entries.size, 0);
});

test("corrupted cache entries are removed and replaced from the network", async () => {
  const storage = new MemoryCacheStorage();
  const url = "https://assets.example/models/gallery.glb";
  storage.cache.entries.set(
    url,
    new Response(new Uint8Array([1, 2, 3]), {
      headers: { [CACHED_AT]: "1000" },
    }),
  );
  let fetches = 0;
  const { manager } = createManager({
    url,
    storage,
    fetchImpl: async () => {
      fetches += 1;
      return glbResponse();
    },
  });

  assert.equal((await manager.load()).source, "network");
  await manager.whenPersistenceSettles();
  assert.equal(fetches, 1);
  assert.equal((await storage.cache.match(url)).ok, true);
});

test("retry calls are deduplicated after a failure", async () => {
  let fetches = 0;
  const { manager } = createManager({
    fetchImpl: async () => {
      fetches += 1;
      return fetches === 1
        ? new Response("temporary", { status: 503 })
        : glbResponse();
    },
  });
  await assert.rejects(manager.load(), /failed \(503\)/);

  const first = manager.retry();
  const second = manager.retry();
  assert.strictEqual(first, second);
  await Promise.all([first, second]);
  assert.equal(fetches, 2);
  assert.equal(manager.getSnapshot().phase, "ready");
});

test("a model URL change uses a new key and removes only old gallery entries", async () => {
  const storage = new MemoryCacheStorage();
  const oldUrl = "https://assets.example/models/gallery-v1.glb";
  const newUrl = "https://assets.example/models/gallery-v2.glb";
  storage.cache.entries.set(oldUrl, glbResponse({ cachedAt: 1_000 }));
  const { manager } = createManager({ url: newUrl, storage });

  const resource = await manager.load();
  await manager.whenPersistenceSettles();
  assert.equal(resource.modelUrl, newUrl);
  assert.deepEqual([...storage.cache.entries.keys()], [newUrl]);
});

test("parse failure revokes the session URL and retry downloads a new copy", async () => {
  let fetches = 0;
  const { manager, revoked } = createManager({
    fetchImpl: async () => {
      fetches += 1;
      return glbResponse();
    },
  });
  const first = await manager.load();
  manager.reportParseFailure(new Error("parse failed"));
  assert.deepEqual(revoked, [first.sourceUrl]);
  assert.equal(manager.getSnapshot().phase, "error");

  const second = await manager.retry();
  assert.notEqual(second.sourceUrl, first.sourceUrl);
  assert.equal(fetches, 2);
});

test("a site-relative model URL reuses its own cache entry", async () => {
  // Browsers resolve relative cache keys against the page and store them absolute.
  const base = "https://site.example/gallery";
  const resolve = (input) =>
    input instanceof Request ? input.url : new URL(String(input), base).href;
  const entries = new Map();
  const cache = {
    async match(input) {
      return entries.get(resolve(input))?.clone();
    },
    async put(input, response) {
      entries.set(resolve(input), response.clone());
    },
    async delete(input) {
      return entries.delete(resolve(input));
    },
    async keys() {
      return [...entries.keys()].map((url) => new Request(url));
    },
  };
  entries.set(
    "https://site.example/models/room.v2.glb",
    glbResponse({ payloadBytes: 8, cachedAt: 900 }),
  );
  let requests = 0;
  const manager = new GalleryAssetManager({
    modelUrl: "/models/room.v2.glb",
    fetchImpl: async () => {
      requests += 1;
      return glbResponse({ payloadBytes: 8 });
    },
    getCacheStorage: () => ({ open: async () => cache }),
    createObjectURL: () => "blob:room",
    revokeObjectURL: () => {},
    now: () => 1_000,
  });
  const resource = await manager.load();
  assert.equal(resource.source, "persistent-cache");
  assert.equal(requests, 0);
  assert.equal(entries.size, 1);
});

test("an expired model cache falls back to the visitor's offline copy, without the network", async () => {
  const storage = new MemoryCacheStorage();
  const url = "https://assets.example/models/gallery.glb";
  // Cached 30 days ago: past the 7-day limit of the normal model cache.
  storage.cache.entries.set(url, glbResponse({ cachedAt: 1_000 - 30 * 24 * 60 * 60 * 1000 }));
  let fetches = 0;
  const manager = new GalleryAssetManager({
    modelUrl: url,
    fetchImpl: async () => {
      fetches += 1;
      throw new TypeError("Failed to fetch (offline)");
    },
    getCacheStorage: () => storage,
    createObjectURL: () => "blob:offline",
    revokeObjectURL: () => undefined,
    now: () => 1_000,
    findOffline: async (requested) => (requested === url ? glbResponse({ payloadBytes: 16 }) : undefined),
  });
  const resource = await manager.load();
  assert.equal(fetches, 0);
  assert.equal(resource.source, "persistent-cache");
  assert.equal(resource.size, 28);
});

test("Try again with no connection still opens the offline copy", async () => {
  const url = "https://assets.example/models/gallery.glb";
  const manager = new GalleryAssetManager({
    modelUrl: url,
    fetchImpl: async () => {
      throw new TypeError("Failed to fetch (offline)");
    },
    getCacheStorage: () => new MemoryCacheStorage(),
    createObjectURL: () => "blob:offline",
    revokeObjectURL: () => undefined,
    findOffline: async () => glbResponse(),
  });
  const resource = await manager.retry();
  assert.equal(resource.source, "persistent-cache");
  assert.equal(manager.getSnapshot().phase, "ready");
});

test("a corrupt offline copy is ignored rather than shown as a broken room", async () => {
  const manager = new GalleryAssetManager({
    modelUrl: "https://assets.example/models/gallery.glb",
    fetchImpl: async () => glbResponse({ payloadBytes: 2 }),
    getCacheStorage: () => undefined,
    createObjectURL: () => "blob:x",
    revokeObjectURL: () => undefined,
    findOffline: async () => new Response(new Uint8Array([1, 2, 3])),
  });
  const resource = await manager.load();
  assert.equal(resource.source, "network");
});
