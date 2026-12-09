# Gallery asset cache

The gallery room has one authoritative source: `ASSETS.gallery` in
`src/lib/assets.ts`. The application does not load a local room fallback or a
second remote GLB.

## Lifecycle

`GalleryAssetPreloader` is mounted by the root layout. After client hydration it
starts `galleryAssetManager`, so the download belongs to the application rather
than to `/` or `/gallery`. Next.js client-side navigation leaves the root layout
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

Automatic preloading applies on desktop and mobile. A first uncached visit can
therefore transfer and store approximately 68.45 MB even if the visitor never
opens the gallery. Cache Storage may retain roughly one additional on-disk copy
alongside the browser's HTTP cache; browsers can evict either under storage
pressure. JavaScript cannot keep a download running after the tab or browser is
closed or the operating system suspends it.
