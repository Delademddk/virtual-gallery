export type GalleryAssetPhase =
  | "idle"
  | "checking-cache"
  | "downloading"
  | "preparing"
  | "ready"
  | "error";

export type GalleryAssetSource = "persistent-cache" | "network" | null;

export type GalleryAssetSnapshot = Readonly<{
  phase: GalleryAssetPhase;
  modelUrl: string;
  sourceUrl: string | null;
  source: GalleryAssetSource;
  loadedBytes: number;
  totalBytes: number;
  cacheLookupMs: number | null;
  downloadMs: number | null;
  networkRequestCount: number;
  error: string | null;
}>;

export type GalleryAssetResource = Readonly<{
  modelUrl: string;
  sourceUrl: string;
  size: number;
  source: Exclude<GalleryAssetSource, null>;
}>;

type CacheLike = Pick<Cache, "delete" | "keys" | "match" | "put">;
type CacheStorageLike = Pick<CacheStorage, "open">;

export type GalleryAssetManagerOptions = {
  modelUrl: string;
  fetchImpl?: typeof fetch;
  getCacheStorage?: () => CacheStorageLike | undefined;
  createObjectURL?: (blob: Blob) => string;
  revokeObjectURL?: (url: string) => void;
  now?: () => number;
  cacheName?: string;
  maxAgeMs?: number;
  /**
   * Looks the model up in the visitor's offline copy (src/lib/offlinePack.ts).
   * That copy never expires: it is replaced only by a complete newer one.
   */
  findOffline?: (url: string) => Promise<Response | undefined>;
};

/** Same as markGallery in galleryTiming.ts (kept local for the Node tests). */
function markGallery(name: string) {
  try {
    globalThis.performance?.mark?.(`azania:${name}`);
  } catch {
    // Timing is diagnostic only.
  }
}

const CACHE_NAME = "azania-gallery-glb-v1";
const CACHE_TIMESTAMP_HEADER = "x-azania-gallery-cached-at";
const DEFAULT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const GLB_HEADER_BYTES = 12;

function initialSnapshot(modelUrl: string): GalleryAssetSnapshot {
  return {
    phase: "idle",
    modelUrl,
    sourceUrl: null,
    source: null,
    loadedBytes: 0,
    totalBytes: 0,
    cacheLookupMs: null,
    downloadMs: null,
    networkRequestCount: 0,
    error: null,
  };
}

function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "The gallery model could not load.";
}

async function validateGlb(blob: Blob) {
  if (blob.size < GLB_HEADER_BYTES) {
    throw new Error("The gallery model is incomplete.");
  }
  const header = await blob.slice(0, GLB_HEADER_BYTES).arrayBuffer();
  const bytes = new Uint8Array(header);
  const view = new DataView(header);
  const isGlb =
    bytes[0] === 0x67 &&
    bytes[1] === 0x6c &&
    bytes[2] === 0x54 &&
    bytes[3] === 0x46;
  const version = view.getUint32(4, true);
  const declaredLength = view.getUint32(8, true);
  if (!isGlb || version !== 2 || declaredLength !== blob.size) {
    throw new Error("The gallery model cache entry is invalid.");
  }
}

function copyResponseHeaders(response: Response, blob: Blob, cachedAt: number) {
  const headers = new Headers();
  headers.set(
    "content-type",
    response.headers.get("content-type") || blob.type || "model/gltf-binary",
  );
  headers.set("content-length", String(blob.size));
  headers.set(CACHE_TIMESTAMP_HEADER, String(cachedAt));
  for (const name of ["etag", "last-modified"]) {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}

export class GalleryAssetManager {
  private readonly options: GalleryAssetManagerOptions;
  private snapshot: GalleryAssetSnapshot;
  private readonly listeners = new Set<() => void>();
  private inFlight: Promise<GalleryAssetResource> | null = null;
  private resource: GalleryAssetResource | null = null;
  private persistence: Promise<void> | null = null;
  private lastProgressAt = 0;
  private lastProgressFraction = 0;

  private readonly fetchImpl: typeof fetch;
  private readonly getCacheStorage: () => CacheStorageLike | undefined;
  private readonly createObjectURL: (blob: Blob) => string;
  private readonly revokeObjectURL: (url: string) => void;
  private readonly now: () => number;
  private readonly cacheName: string;
  private readonly maxAgeMs: number;

  constructor(options: GalleryAssetManagerOptions) {
    this.options = options;
    this.snapshot = initialSnapshot(options.modelUrl);
    this.fetchImpl = options.fetchImpl ?? fetch.bind(globalThis);
    this.getCacheStorage =
      options.getCacheStorage ??
      (() => (typeof caches === "undefined" ? undefined : caches));
    this.createObjectURL =
      options.createObjectURL ?? URL.createObjectURL.bind(URL);
    this.revokeObjectURL =
      options.revokeObjectURL ?? URL.revokeObjectURL.bind(URL);
    this.now = options.now ?? Date.now;
    this.cacheName = options.cacheName ?? CACHE_NAME;
    this.maxAgeMs = options.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
  }

  getSnapshot = () => this.snapshot;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private setSnapshot(patch: Partial<GalleryAssetSnapshot>, emit = true) {
    this.snapshot = { ...this.snapshot, ...patch };
    if (emit) this.listeners.forEach((listener) => listener());
  }

  private start(options: { skipCache: boolean; clearPersistent: boolean }) {
    if (this.inFlight) return this.inFlight;
    if (this.resource && !options.clearPersistent) {
      return Promise.resolve(this.resource);
    }
    if (this.snapshot.phase === "error" && !options.clearPersistent) {
      return Promise.reject(
        new Error(this.snapshot.error ?? "The gallery model could not load."),
      );
    }

    const operation = this.run(options);
    this.inFlight = operation;
    void operation
      .finally(() => {
        if (this.inFlight === operation) this.inFlight = null;
      })
      .catch(() => undefined);
    return operation;
  }

  load = () => this.start({ skipCache: false, clearPersistent: false });

  retry = () => {
    if (this.inFlight) return this.inFlight;
    this.releaseResource();
    this.setSnapshot({
      phase: "idle",
      sourceUrl: null,
      source: null,
      loadedBytes: 0,
      totalBytes: 0,
      cacheLookupMs: null,
      downloadMs: null,
      error: null,
    });
    return this.start({ skipCache: true, clearPersistent: true });
  };

  reportParseFailure = (error?: unknown) => {
    this.releaseResource();
    this.setSnapshot({
      phase: "error",
      sourceUrl: null,
      source: null,
      error: errorMessage(
        error ?? new Error("The downloaded gallery model could not be prepared."),
      ),
    });
    void (this.persistence ?? Promise.resolve()).then(() =>
      this.deletePersistentEntry(),
    );
  };

  whenPersistenceSettles = () => this.persistence ?? Promise.resolve();

  private async run({
    skipCache,
    clearPersistent,
  }: {
    skipCache: boolean;
    clearPersistent: boolean;
  }) {
    try {
      let cache: CacheLike | undefined;
      const cacheStartedAt = this.now();
      this.setSnapshot({
        phase: skipCache ? "downloading" : "checking-cache",
        error: null,
      });

      try {
        cache = await this.getCacheStorage()?.open(this.cacheName);
        if (cache) {
          await this.removeObsoleteEntries(cache);
          if (clearPersistent) await cache.delete(this.options.modelUrl);
        }
      } catch {
        cache = undefined;
      }

      if (!skipCache) {
        const cached =
          (cache ? await this.readCachedResource(cache) : null) ??
          (await this.readOfflineResource());
        this.setSnapshot({ cacheLookupMs: this.now() - cacheStartedAt });
        if (cached) {
          markGallery("model-from-cache");
          return this.prepareResource(cached, "persistent-cache");
        }
      } else {
        this.setSnapshot({ cacheLookupMs: this.now() - cacheStartedAt });
      }

      try {
        return await this.download(cache);
      } catch (error) {
        // "Try again" skips the caches; with no connection, the visitor's
        // offline copy is still the best answer.
        const offline = skipCache ? await this.readOfflineResource() : null;
        if (!offline) throw error;
        return this.prepareResource(offline, "persistent-cache");
      }
    } catch (error) {
      this.setSnapshot({
        phase: "error",
        sourceUrl: null,
        source: null,
        error: errorMessage(error),
      });
      throw error;
    }
  }

  private async readCachedResource(cache: CacheLike) {
    try {
      const response = await cache.match(this.options.modelUrl);
      if (!response?.ok) return null;
      const cachedAt = Number(response.headers.get(CACHE_TIMESTAMP_HEADER));
      if (!Number.isFinite(cachedAt) || this.now() - cachedAt > this.maxAgeMs) {
        await cache.delete(this.options.modelUrl);
        return null;
      }
      const blob = await response.blob();
      await validateGlb(blob);
      return blob;
    } catch {
      try {
        await cache.delete(this.options.modelUrl);
      } catch {
        // Cache failures never prevent the normal HTTP loading path.
      }
      return null;
    }
  }

  private async readOfflineResource() {
    if (!this.options.findOffline) return null;
    try {
      const response = await this.options.findOffline(this.options.modelUrl);
      if (!response?.ok) return null;
      const blob = await response.blob();
      await validateGlb(blob);
      return blob;
    } catch {
      return null;
    }
  }

  private async download(cache: CacheLike | undefined) {
    const downloadStartedAt = this.now();
    this.setSnapshot({
      phase: "downloading",
      networkRequestCount: this.snapshot.networkRequestCount + 1,
      loadedBytes: 0,
      totalBytes: 0,
    });
    markGallery("model-request");
    const response = await this.fetchImpl(this.options.modelUrl, {
      cache: "default",
      credentials: "omit",
      mode: "cors",
    });
    if (!response.ok) {
      throw new Error(`The gallery model request failed (${response.status}).`);
    }

    const totalBytes = Number(response.headers.get("content-length")) || 0;
    const blob = await this.readResponse(response, totalBytes);
    markGallery("model-downloaded");
    this.setSnapshot({
      phase: "preparing",
      loadedBytes: blob.size,
      totalBytes: totalBytes || blob.size,
      downloadMs: this.now() - downloadStartedAt,
    });
    await validateGlb(blob);
    const resource = this.prepareResource(blob, "network");

    if (cache) {
      const headers = copyResponseHeaders(response, blob, this.now());
      this.persistence = cache
        .put(
          this.options.modelUrl,
          new Response(blob, { status: 200, headers }),
        )
        .catch(() => undefined)
        .then(() => undefined);
    }
    return resource;
  }

  private async readResponse(response: Response, totalBytes: number) {
    if (!response.body) {
      const blob = await response.blob();
      this.publishProgress(blob.size, totalBytes || blob.size, true);
      return blob;
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let loadedBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loadedBytes += value.byteLength;
      this.publishProgress(loadedBytes, totalBytes, false);
    }
    this.publishProgress(loadedBytes, totalBytes || loadedBytes, true);
    // Fetch streams yield Uint8Array<ArrayBuffer> in browsers. The DOM type
    // currently widens that buffer to ArrayBufferLike, so narrow it for Blob.
    return new Blob(chunks as unknown as BlobPart[], {
      type: response.headers.get("content-type") || "model/gltf-binary",
    });
  }

  private publishProgress(
    loadedBytes: number,
    totalBytes: number,
    force: boolean,
  ) {
    const now = this.now();
    const fraction = totalBytes > 0 ? loadedBytes / totalBytes : 0;
    const shouldEmit =
      force ||
      now - this.lastProgressAt >= 100 ||
      fraction - this.lastProgressFraction >= 0.005;
    this.lastProgressAt = shouldEmit ? now : this.lastProgressAt;
    this.lastProgressFraction = shouldEmit
      ? fraction
      : this.lastProgressFraction;
    this.setSnapshot({ loadedBytes, totalBytes }, shouldEmit);
  }

  private prepareResource(
    blob: Blob,
    source: Exclude<GalleryAssetSource, null>,
  ) {
    this.releaseResource();
    const sourceUrl = this.createObjectURL(blob);
    const resource: GalleryAssetResource = {
      modelUrl: this.options.modelUrl,
      sourceUrl,
      size: blob.size,
      source,
    };
    this.resource = resource;
    this.setSnapshot({
      phase: "ready",
      sourceUrl,
      source,
      loadedBytes: blob.size,
      totalBytes: blob.size,
      error: null,
    });
    return resource;
  }

  private releaseResource() {
    if (!this.resource) return;
    this.revokeObjectURL(this.resource.sourceUrl);
    this.resource = null;
  }

  private async removeObsoleteEntries(cache: CacheLike) {
    try {
      const entries = await cache.keys();
      await Promise.all(
        entries
          // Cache entries store absolute URLs; resolve the configured URL
          // the same way, or a site-relative model URL would never match and
          // its own entry would be deleted on every visit.
          .filter(
            (entry) =>
              entry.url !== new URL(this.options.modelUrl, entry.url).href,
          )
          .map((entry) => cache.delete(entry)),
      );
    } catch {
      // This cache is gallery-specific; cleanup is best-effort only.
    }
  }

  private async deletePersistentEntry() {
    try {
      const cache = await this.getCacheStorage()?.open(this.cacheName);
      await cache?.delete(this.options.modelUrl);
    } catch {
      // The normal HTTP cache remains available when Cache Storage fails.
    }
  }
}

