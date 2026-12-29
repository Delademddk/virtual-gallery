/*
 * AZANIA offline service worker. Registered only after a visitor chooses
 * "Download gallery for offline use" (or already has a saved copy).
 * See docs/offline.md.
 *
 * It never stores anything itself: the page saves a complete copy of the
 * gallery into Cache Storage (src/lib/offlinePack.ts) and writes a pointer to
 * it last. This worker only answers from the copy that pointer names:
 *
 * - Pages: from the network first (so visitors online always get the latest
 *   site); the saved page when the network fails or takes over 6 seconds.
 * - Everything else in the copy (code, model, images, audio): from the copy,
 *   with byte ranges for audio, which Safari requires. Anything not in the
 *   copy goes to the network as usual.
 */
const INDEX_CACHE = "azania-offline-index";
const POINTER_URL = "/__azania-offline/current";
const PAGE_TIMEOUT_MS = 6000;

let pointer = null;
let pointerRead = null;
/** True once the pointer has been read: lets requests skip the worker entirely when nothing is saved. */
let pointerKnown = false;

function readPointer() {
  if (!pointerRead) {
    // caches.match doesn't create the index cache when nothing is saved
    // (caches.open would, leaving an empty cache behind after Remove).
    pointerRead = caches
      .match(POINTER_URL, { cacheName: INDEX_CACHE })
      .then((response) => (response ? response.json() : null))
      .then((value) => {
        pointer = value && value.complete ? value : null;
        pointerKnown = true;
        return pointer;
      })
      .catch(() => {
        pointer = null;
        pointerKnown = true;
        return null;
      });
  }
  return pointerRead;
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(Promise.all([self.clients.claim(), readPointer()]));
});
// The page says when it saved, updated or removed the copy.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "azania-offline-changed") {
    pointerRead = null;
    pointerKnown = false;
    event.waitUntil(readPointer());
  }
});

async function fromCopy(request) {
  const current = await readPointer();
  if (!current) return null;
  // caches.match never creates a cache, so a copy removed a moment ago (before
  // the page's "changed" message arrives) isn't recreated as an empty cache.
  const exact = await caches.match(request, { cacheName: current.cacheName, ignoreVary: true });
  if (exact) return exact;
  // Images are saved under their versioned URL (?v=<content hash>); the home
  // page asks for some without it. Same path, same file.
  if (new URL(request.url).pathname.startsWith("/images/")) {
    return (
      (await caches.match(request, { cacheName: current.cacheName, ignoreVary: true, ignoreSearch: true })) ||
      null
    );
  }
  return null;
}

async function savedPage(url) {
  const current = await readPointer();
  if (!current) return null;
  const options = { cacheName: current.cacheName, ignoreSearch: true };
  const path = url.pathname.replace(/\/+$/, "") || "/";
  return (
    (await caches.match(path, options)) ||
    // Any other page of the site offline: the gallery is what was saved.
    (await caches.match("/gallery", options))
  );
}

/** Answers a Range request (audio and video) from a complete saved file. */
async function withRange(request, response) {
  const range = request.headers.get("range");
  if (!range || response.status !== 200) return response;
  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  const body = await response.arrayBuffer();
  const size = body.byteLength;
  if (!match || (!match[1] && !match[2])) return new Response(body, { status: 200, headers: response.headers });
  let start;
  let end;
  if (match[1]) {
    start = Number(match[1]);
    end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  } else {
    start = Math.max(0, size - Number(match[2]));
    end = size - 1;
  }
  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  const headers = new Headers(response.headers);
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));
  headers.set("Accept-Ranges", "bytes");
  return new Response(body.slice(start, end + 1), { status: 206, headers });
}

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms));
}

async function page(event) {
  const url = new URL(event.request.url);
  try {
    const response = await Promise.race([fetch(event.request), timeout(PAGE_TIMEOUT_MS)]);
    // A server error with a copy available: the copy is more useful.
    if (response.status >= 500) {
      const saved = await savedPage(url);
      if (saved) return saved;
    }
    return response;
  } catch (error) {
    const saved = await savedPage(url);
    if (saved) return saved;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (request.mode === "navigate" && url.origin === self.location.origin) {
    event.respondWith(page(event));
    return;
  }
  // Next.js data requests for client-side navigation are never saved: when
  // they fail offline, Next.js loads the page normally, which is answered above.
  if (url.searchParams.has("_rsc") || request.headers.get("RSC")) return;
  // Nothing saved: let the browser handle the request as if there were no worker.
  if (pointerKnown && !pointer) return;
  event.respondWith(
    (async () => {
      const saved = await fromCopy(request).catch(() => null);
      if (saved) return withRange(request, saved);
      return fetch(request);
    })(),
  );
});
