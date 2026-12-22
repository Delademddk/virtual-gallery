# Gallery asset cache

The gallery room has one authoritative source: `ASSETS.gallery` in
`src/lib/assets.ts`. The application does not load a local room fallback or a
second remote GLB.

## Lifecycle

`GalleryAssetPreloader` is mounted by the root layout, so the download belongs
to the application rather than to one page. It starts `galleryAssetManager`:

- on `/gallery`, straight away;
- on other pages, only when the visitor shows intent: pointing at, focusing or
  touching a link to `/gallery`. The homepage never starts it by itself;
- never speculatively on constrained connections (`Save-Data`, or an effective
  connection type of 2G/3G). Those visitors load the model when they open the
  gallery. Next.js client-side navigation leaves the root layout
and the module-level manager alive. Repeated mounts and concurrent callers join
the same promise.

The manager checks its dedicated `azania-gallery-glb-v1` Cache Storage cache,
then streams one normal CORS request with byte progress. A completed GLB is
validated before it becomes ready. The binary is exposed through one stable
object URL, and React Three Fiber's loader cache reuses the parsed GLTF for that
URL. Gallery scene clones keep mutable materials and object transforms isolated;
shared geometry and textures are not disposed when a clone unmounts.

Cache Storage is an optimization, not a requirement. Cache read, write, quota,
and private-browsing failures fall back to the ordinary HTTP cache and network
request. The homepage remains usable if background loading fails. The gallery's
retry action clears only the current gallery entry and starts one deduplicated
request.

## Freshness and model updates

Explicit cache entries are fresh for seven days, matching the current browser
cache policy. The full `ASSETS.gallery` URL is the cache key. A new URL therefore
creates a new entry, and the manager removes obsolete entries only from its own
gallery-specific cache.

Site-relative model URLs (for example `/models/...`) are supported: cache entries
are compared as absolute URLs (fixed 9 December 2026; before that, a relative URL
deleted its own entry on every visit).

Publish future model revisions under a versioned filename, for example
`Virtual_Gallery_Final_v2.glb`, and update `ASSETS.gallery`. Replacing bytes at
the same URL can remain hidden behind the seven-day browser, CDN, and explicit
cache lifetimes; doing that requires coordinated invalidation of all three
layers.

The cache contains only the GLB binary. Parsed Three.js objects remain in memory
for the current tab and are rebuilt after a browser restart. An unfinished
response is never stored, and an interrupted request cannot be resumed from its
previous byte by this implementation.

## Data and storage

Before 9 December 2026 the model was preloaded on every page, so a first visit to
the homepage transferred about 68.45 MB even if the visitor never opened the
gallery. It is now downloaded only on the gallery page or after intent (see
Lifecycle). Cache Storage may retain roughly one additional on-disk copy
alongside the browser's HTTP cache; browsers can evict either under storage
pressure. JavaScript cannot keep a download running after the tab or browser is
closed or the operating system suspends it.

## Speed (measured 9 December 2026)

Production build, Chrome on an Apple M1. "Enter" is when the Enter button
becomes available: the room is decoded, collision and routes are built and the
tour-stop thumbnails are rendered.

| Visit | Live CDN, current model (68.4 MB) | Local, throttled to the CDN's 3.2 MB/s: current model | Same: optimised model (13.7 MB) |
| --- | --- | --- | --- |
| Fresh (empty browser profile) | 23.1 s | 10.9 s | 4.7–6.4 s |
| Repeat (model in Cache Storage) | 2.4 s | 1.9 s | 1.75 s |

The local "current model" column is faster than the CDN because the local Next
server gzips the file (30 MB on the wire); the CDN sends it uncompressed. After
download, preparation takes about 2 s (decoding, collision and routes about
0.1 s, thumbnails and first shader compiles 0.3–0.6 s). Timings are recorded as
`azania:*` entries in the browser's Performance panel (`src/lib/galleryTiming.ts`).

### The optimised model (live since 22 December 2026)

`assets/models/Virtual_Gallery_Final.meshopt-b7c4fae2f0.glb` is the current room,
optimised with `scripts/optimize-gallery-model.mjs`: unused tangents removed,
attributes quantised (KHR_mesh_quantization) and geometry compressed
(EXT_meshopt_compression). It renders identically in the gallery; the site
decodes it with Three's MeshoptDecoder, registered on the loader.

It is served from
`https://assets.randgfoods.com/assets/models/Virtual_Gallery_Final.meshopt-b7c4fae2f0.glb`
(byte-identical to the repository copy, 13,725,092 bytes, `model/gltf-binary`,
`Cache-Control: public, max-age=31536000, immutable`, `Access-Control-Allow-Origin: *`,
range requests supported). `src/lib/hostedAssets.json` records it; the old
68 MB file stays on the host for rollback ([ci-cd.md](ci-cd.md#rollback)).

Measured 22 December 2026 (production build, Chrome with GPU, Apple M1, live host):

| Visit | Model on the wire | Model download | Enter available |
| --- | --- | --- | --- |
| Fresh (empty profile) | 13.74 MB, one request, old model not requested | 7.2 s | 16.9 s (5.1 s of it rendering tour thumbnails) |
| Repeat (Cache Storage) | 0 (no request) | none | 2.2 s |

**Still open on the host:** it sends the model uncompressed (gzip or Brotli for
`model/gltf-binary` would take 13.7 MB to about 7.8 MB), and Cloudflare reports
`cf-cache-status: DYNAMIC`, so the file is not cached at Cloudflare's edge and
every first visit is served from the origin bucket. Both are host settings, not
code changes.

Whether to commit the optimised file to git or keep it only on the host is a team
decision (**To be confirmed**); CONTRIBUTING keeps very large models out of git.

## Other gallery files

Paintings, the skybox, exhibit texts and audio in `public/` get a content hash in
their URL (`versioned()` in `src/lib/assets.ts`, manifest generated by
`scripts/asset-versions.mjs` before `dev` and `build`). With `?v=` they are cached
for a year (`immutable`); without it for an hour with background revalidation
(`headers()` in `next.config.ts`). The gallery music streams only once it plays
(`preload="none"`); audio guides already load on Play.
