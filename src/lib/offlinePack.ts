/**
 * "Download gallery for offline use": saves everything the gallery needs into
 * Cache Storage, where the service worker (public/sw.js) serves it from when
 * there is no connection. See docs/offline.md.
 *
 * Safety rules:
 * - Each build's files go into their own cache, `azania-offline-<version>`.
 *   The pointer that the service worker follows ("current") is only written
 *   after every file has been stored and checked, so "Available offline" is
 *   never shown, and never served, for an incomplete copy.
 * - An interrupted download keeps what it saved; Retry resumes from there.
 *   The previous complete copy, if any, keeps working until the new one is
 *   complete, and is deleted only then.
 * - Files that did not change between builds are copied from the previous
 *   copy instead of downloaded again.
 * - Storage is checked before starting, and a full disk stops the download
 *   with a clear message instead of leaving a broken copy.
 *
 * No path aliases here: the Node unit tests import this file directly.
 */

export const PACK_PREFIX = "azania-offline-";
export const INDEX_CACHE = "azania-offline-index";
/** Fired on window after the offline copy is saved or removed. */
export const OFFLINE_UPDATED_EVENT = "azania-offline-updated";
/** Where the pointer to the complete copy is stored (never a real page). */
export const POINTER_URL = "/__azania-offline/current";
export const MANIFEST_URL = "/_next/static/azania-offline.json";
/** Pages are not in the build manifest; this is a generous allowance each. */
export const DOCUMENT_ESTIMATE = 120_000;
/** Kept free on the device beyond the download itself. */
export const STORAGE_MARGIN = 25_000_000;

export type OfflineManifest = {
  version: string;
  buildId: string;
  static: { url: string; bytes: number }[];
  files: Record<string, number>;
  model: { url: string; bytes: number };
};

export type PackGroup = "app" | "model" | "art" | "narration" | "music";

export type PackItem = {
  url: string;
  /** Expected size; 0 when not known in advance (pages). */
  bytes: number;
  group: PackGroup;
  kind?: "document" | "model";
};

export type PackPlan = {
  version: string;
  items: PackItem[];
  totalBytes: number;
  bytesByGroup: Record<PackGroup, number>;
  /** Model URL, so the gallery can find it in the copy. */
  modelUrl: string;
};

export type PackPointer = {
  version: string;
  cacheName: string;
  complete: true;
  savedAt: number;
  bytes: number;
  urls: string[];
  modelUrl: string;
  includes: { narration: boolean; music: string[] };
};

export type PackSelection = {
  /** Pages to save, e.g. ["/gallery", "/"]. */
  documents: string[];
  /** Images, texts and the panorama the gallery shows (versioned URLs). */
  art: string[];
  narration: string[];
  music: { id: string; url: string }[];
  includeNarration: boolean;
  /** Ids of the music tracks to include. */
  musicIds: string[];
};

/** Path of a site URL without its query, to look up its size. */
function pathOf(url: string) {
  try {
    return decodeURI(new URL(url, "https://azania.invalid").pathname);
  } catch {
    return url.split("?")[0];
  }
}

export function planPack(manifest: OfflineManifest, selection: PackSelection): PackPlan {
  const items: PackItem[] = [];
  const seen = new Set<string>();
  const add = (item: PackItem) => {
    if (seen.has(item.url)) return;
    seen.add(item.url);
    items.push(item);
  };
  for (const url of selection.documents) add({ url, bytes: 0, group: "app", kind: "document" });
  for (const file of manifest.static) add({ url: file.url, bytes: file.bytes, group: "app" });
  add({ url: manifest.model.url, bytes: manifest.model.bytes, group: "model", kind: "model" });
  const sized = (url: string, group: PackGroup) =>
    add({ url, bytes: manifest.files[pathOf(url)] ?? 0, group });
  selection.art.forEach((url) => sized(url, "art"));
  if (selection.includeNarration) selection.narration.forEach((url) => sized(url, "narration"));
  selection.music
    .filter((track) => selection.musicIds.includes(track.id))
    .forEach((track) => sized(track.url, "music"));
  const bytesByGroup: Record<PackGroup, number> = { app: 0, model: 0, art: 0, narration: 0, music: 0 };
  for (const item of items) bytesByGroup[item.group] += item.bytes || (item.kind === "document" ? DOCUMENT_ESTIMATE : 0);
  return {
    version: manifest.version,
    items,
    totalBytes: Object.values(bytesByGroup).reduce((sum, value) => sum + value, 0),
    bytesByGroup,
    modelUrl: manifest.model.url,
  };
}

export class OfflineStorageError extends Error {
  readonly neededBytes: number;
  readonly availableBytes: number;
  constructor(message: string, neededBytes = 0, availableBytes = 0) {
    super(message);
    this.name = "OfflineStorageError";
    this.neededBytes = neededBytes;
    this.availableBytes = availableBytes;
  }
}

export class OfflineDownloadError extends Error {
  readonly url: string;
  constructor(message: string, url = "") {
    super(message);
    this.name = "OfflineDownloadError";
    this.url = url;
  }
}

type CachesLike = Pick<CacheStorage, "open" | "keys" | "delete">;

export type PackEnvironment = {
  fetch: typeof fetch;
  caches: CachesLike;
  /** navigator.storage, when the browser has it. */
  storage?: Pick<StorageManager, "estimate" | "persist" | "persisted">;
  /**
   * The gallery model as already downloaded in this visit (a blob: URL), so it
   * is not fetched twice.
   */
  modelInMemory?: () => string | null;
  /** Other caches that may already hold the model (the 7-day model cache). */
  modelCacheName?: string;
};

export type PackProgress = {
  phase: "checking" | "downloading" | "verifying" | "complete";
  doneBytes: number;
  totalBytes: number;
  doneFiles: number;
  totalFiles: number;
  /** Already saved before this run (resumed or unchanged since last version). */
  reusedBytes: number;
};

async function readPointer(caches: CachesLike): Promise<PackPointer | null> {
  try {
    // Opening a cache creates it: look first, so reading changes nothing.
    if (!(await caches.keys()).includes(INDEX_CACHE)) return null;
    const index = await caches.open(INDEX_CACHE);
    const response = await index.match(POINTER_URL);
    if (!response) return null;
    const pointer = (await response.json()) as PackPointer;
    return pointer?.complete && pointer.cacheName ? pointer : null;
  } catch {
    return null;
  }
}

export type PackStatus =
  | { state: "none" }
  | { state: "partial"; version: string; savedFiles: number }
  | { state: "available"; pointer: PackPointer; updateAvailable: boolean }
  /** The pointer exists but files are missing (cleared by the browser). */
  | { state: "damaged"; pointer: PackPointer; missing: number };

/**
 * What is saved on this device. With a manifest (online) it also tells
 * whether the saved copy is out of date. Every file is checked, so a copy
 * the browser partly evicted is reported as damaged, never as available.
 */
export async function readPackStatus(
  caches: CachesLike,
  manifest?: OfflineManifest | null,
): Promise<PackStatus> {
  const pointer = await readPointer(caches);
  if (pointer) {
    let missing = 0;
    try {
      const cache = await caches.open(pointer.cacheName);
      const keys = new Set((await cache.keys()).map((request) => request.url));
      for (const url of pointer.urls) {
        if (keys.has(url) || keys.has(new URL(url, "https://azania.invalid").href)) continue;
        if (!(await cache.match(url))) missing++;
      }
    } catch {
      missing = pointer.urls.length;
    }
    if (missing) return { state: "damaged", pointer, missing };
    return {
      state: "available",
      pointer,
      updateAvailable: Boolean(manifest && manifest.version !== pointer.version),
    };
  }
  try {
    const names = (await caches.keys()).filter((name) => name.startsWith(PACK_PREFIX) && name !== INDEX_CACHE);
    for (const name of names) {
      const saved = (await (await caches.open(name)).keys()).length;
      if (saved) return { state: "partial", version: name.slice(PACK_PREFIX.length), savedFiles: saved };
    }
  } catch {
    // No Cache Storage: nothing saved.
  }
  return { state: "none" };
}

/** Reads a response body, reporting bytes as they arrive. */
async function readBody(response: Response, onBytes: (bytes: number) => void, signal?: AbortSignal) {
  if (!response.body) {
    const blob = await response.blob();
    onBytes(blob.size);
    return blob;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  while (true) {
    if (signal?.aborted) {
      await reader.cancel().catch(() => undefined);
      throw new DOMException("Download cancelled", "AbortError");
    }
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    onBytes(value.byteLength);
  }
  return new Blob(chunks as unknown as BlobPart[], {
    type: response.headers.get("content-type") ?? "",
  });
}

function storedResponse(blob: Blob, source: Response, kind?: PackItem["kind"]) {
  const headers = new Headers();
  const type =
    source.headers.get("content-type") ||
    blob.type ||
    (kind === "model" ? "model/gltf-binary" : "application/octet-stream");
  headers.set("content-type", type);
  headers.set("content-length", String(blob.size));
  for (const name of ["etag", "last-modified"]) {
    const value = source.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set("x-azania-offline", "1");
  return new Response(blob, { status: 200, headers });
}

function isQuotaError(error: unknown) {
  return (
    error instanceof DOMException &&
    (error.name === "QuotaExceededError" || error.code === 22)
  );
}

/**
 * Downloads (or resumes, or updates) the offline copy described by `plan`.
 * Resolves with the new pointer once every file is stored and checked.
 */
export async function downloadPack(
  plan: PackPlan,
  env: PackEnvironment,
  {
    onProgress,
    signal,
    includes,
  }: {
    onProgress?: (progress: PackProgress) => void;
    signal?: AbortSignal;
    includes: PackPointer["includes"];
  },
): Promise<PackPointer> {
  const cacheName = `${PACK_PREFIX}${plan.version}`;
  const target = await env.caches.open(cacheName);
  const previous = await readPointer(env.caches);
  const previousCache =
    previous && previous.cacheName !== cacheName ? await env.caches.open(previous.cacheName) : null;
  const modelCache = env.modelCacheName ? await env.caches.open(env.modelCacheName).catch(() => null) : null;

  const progress: PackProgress = {
    phase: "checking",
    doneBytes: 0,
    totalBytes: plan.totalBytes,
    doneFiles: 0,
    totalFiles: plan.items.length,
    reusedBytes: 0,
  };
  const emit = () => onProgress?.({ ...progress });
  emit();

  // What still has to come from the network.
  const todo: PackItem[] = [];
  const estimate = (item: PackItem) => item.bytes || (item.kind === "document" ? DOCUMENT_ESTIMATE : 0);
  for (const item of plan.items) {
    // Pages are always fetched again, so they match this build's files.
    const saved = item.kind === "document" ? null : await target.match(item.url);
    if (saved) {
      progress.doneBytes += estimate(item);
      progress.reusedBytes += estimate(item);
      progress.doneFiles++;
      continue;
    }
    const reusable =
      item.kind !== "document" &&
      ((await previousCache?.match(item.url)) ??
        (item.kind === "model" ? await modelCache?.match(item.url) : undefined));
    if (reusable) {
      try {
        await target.put(item.url, reusable);
      } catch (error) {
        if (isQuotaError(error))
          throw new OfflineStorageError("Your device ran out of storage space while saving the gallery.");
        throw error;
      }
      progress.doneBytes += estimate(item);
      progress.reusedBytes += estimate(item);
      progress.doneFiles++;
      continue;
    }
    todo.push(item);
  }
  emit();

  const needed = todo.reduce((sum, item) => sum + estimate(item), 0);
  if (env.storage && needed > 0) {
    try {
      const { quota = 0, usage = 0 } = await env.storage.estimate();
      const available = Math.max(0, quota - usage);
      if (quota > 0 && available < needed + STORAGE_MARGIN) {
        throw new OfflineStorageError(
          "There isn’t enough free storage on this device for the offline gallery.",
          needed + STORAGE_MARGIN,
          available,
        );
      }
    } catch (error) {
      if (error instanceof OfflineStorageError) throw error;
      // estimate() unavailable: rely on the quota error below.
    }
  }

  progress.phase = "downloading";
  emit();
  for (const item of todo) {
    if (signal?.aborted) throw new DOMException("Download cancelled", "AbortError");
    let counted = 0;
    const onBytes = (bytes: number) => {
      counted += bytes;
      progress.doneBytes += bytes;
      emit();
    };
    let response: Response;
    let blob: Blob;
    const memory = item.kind === "model" ? env.modelInMemory?.() : null;
    try {
      if (memory) {
        response = await env.fetch(memory);
        blob = await readBody(response, onBytes, signal);
      } else {
        response = await env.fetch(item.url, {
          // Pages: this build's current HTML. Versioned files never change.
          cache: item.kind === "document" ? "no-cache" : "default",
          credentials: item.kind === "model" ? "omit" : "same-origin",
          mode: item.kind === "model" && /^https?:/.test(item.url) ? "cors" : undefined,
          signal,
        });
        if (!response.ok || response.type === "opaque")
          throw new OfflineDownloadError(`Couldn’t download ${pathOf(item.url)} (${response.status || "blocked"}).`, item.url);
        blob = await readBody(response, onBytes, signal);
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      if (error instanceof OfflineDownloadError) throw error;
      throw new OfflineDownloadError(
        "The connection was interrupted. What was saved is kept: choose Retry to continue.",
        item.url,
      );
    }
    if (item.bytes && blob.size !== item.bytes) {
      throw new OfflineDownloadError(
        `${pathOf(item.url)} is not the expected file (the site may have just been updated). Choose Retry.`,
        item.url,
      );
    }
    if (item.kind === "document" && !/text\/html/.test(response.headers.get("content-type") ?? "")) {
      throw new OfflineDownloadError(`The page ${item.url} didn’t download correctly. Choose Retry.`, item.url);
    }
    try {
      await target.put(item.url, storedResponse(blob, response, item.kind));
    } catch (error) {
      if (isQuotaError(error))
        throw new OfflineStorageError("Your device ran out of storage space while saving the gallery.");
      throw error;
    }
    // Pages have no size in advance: count what actually arrived.
    if (!item.bytes) progress.totalBytes += Math.max(0, counted - estimate(item));
    progress.doneBytes += Math.max(0, estimate(item) - counted);
    progress.doneFiles++;
    emit();
  }

  progress.phase = "verifying";
  emit();
  const missing: string[] = [];
  for (const item of plan.items) if (!(await target.match(item.url))) missing.push(item.url);
  if (missing.length) {
    throw new OfflineDownloadError(
      `${missing.length} file(s) weren’t saved (the browser may have cleared storage). Choose Retry.`,
      missing[0],
    );
  }

  const pointer: PackPointer = {
    version: plan.version,
    cacheName,
    complete: true,
    savedAt: Date.now(),
    bytes: progress.totalBytes,
    urls: plan.items.map((item) => item.url),
    modelUrl: plan.modelUrl,
    includes,
  };
  const index = await env.caches.open(INDEX_CACHE);
  await index.put(
    POINTER_URL,
    new Response(JSON.stringify(pointer), { headers: { "content-type": "application/json" } }),
  );
  // Only now is the old copy redundant.
  for (const name of await env.caches.keys()) {
    if (name.startsWith(PACK_PREFIX) && name !== cacheName && name !== INDEX_CACHE)
      await env.caches.delete(name);
  }
  // The gallery reads the model from this copy now: drop the duplicate.
  await modelCache?.delete(plan.modelUrl).catch(() => false);
  progress.phase = "complete";
  progress.doneBytes = progress.totalBytes;
  emit();
  return pointer;
}

/** Deletes every saved copy, finished or not. */
export async function removePack(caches: CachesLike) {
  for (const name of await caches.keys()) {
    if (name.startsWith(PACK_PREFIX)) await caches.delete(name);
  }
}

/** Finds the model in the saved copy (used by the gallery model loader). */
export async function findOfflineModel(caches: CachesLike, url: string) {
  const pointer = await readPointer(caches);
  if (!pointer) return undefined;
  try {
    const cache = await caches.open(pointer.cacheName);
    return (await cache.match(url)) ?? undefined;
  } catch {
    return undefined;
  }
}
