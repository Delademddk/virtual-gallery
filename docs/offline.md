# Offline access

Visitors can save the gallery on their device and use it later without internet. Choose **Settings → Offline** (also reachable from the welcome screen: *Download for offline use, sound and view settings*) and press **Download gallery for offline use**.

A first visit always needs internet. There is no separately packaged offline app. The saved copy lives in the browser that downloaded it.

## What is saved

| Part | Size (28 Dec 2026 build) | Optional |
| --- | --- | --- |
| Gallery page (`/gallery`) and home page (`/`) | about 0.1 MB | No |
| Site code, styles and fonts (`/_next/static`, without source maps) | 2.1 MB | No |
| 3D gallery model, including its embedded textures, from the hosted server | 13.7 MB | No |
| Paintings, artifact photos, exhibit texts, skybox, favicon | about 3.3 MB | No |
| Home page photos: hero (every size the page may pick), interior and close-up | about 1 MB | No |
| Audio guides (15 recordings) | about 6 MB | Yes |
| The music chosen in Settings → Sound: one track, or the gallery playlist's three tracks | 1–3 MB a track; the playlist about 9.5 MB | Yes |

The button shows the total before downloading, for example *Download gallery for offline use (31 MB)*. The meshopt decoder is part of the site code, so no other decoder files are needed.

The hosted model at `assets.randgfoods.com` sends `Access-Control-Allow-Origin: *` and `Content-Length`, so the browser can store it and check its size. This was verified by downloading it and then opening the gallery with every network connection cut (see Testing below).

## How it works

- **`scripts/offline-manifest.mjs`** runs after `npm run build`. It writes `.next/static/azania-offline.json`, listing every build file, every public file the gallery uses, and the model, each with its size. The manifest's `version` is a fingerprint of the build ID, the file sizes and the model URL. The script only writes into `.next`, so the build leaves no changes in git.
- **`src/lib/offlinePack.ts`** plans and downloads the copy into Cache Storage. Each version gets its own cache, `azania-offline-<version>`.
  - **Complete or nothing.** A small pointer saying which copy is complete is written only after every file has been downloaded, its size checked, and every file read back. Until then the interface never says *Available offline*.
  - **Interrupted downloads** (closed tab, lost connection, *Stop download*) keep what was saved. **Retry** fetches only the missing files.
  - **Storage limits.** It checks `navigator.storage.estimate()` first and refuses with the MB needed. If the browser runs out of space part-way through (`QuotaExceededError`), the download stops with a clear message. It asks for persistent storage (`navigator.storage.persist()`) after a successful download.
  - **Updates.** After a new deployment, Settings offers *Update offline copy*. Unchanged files are copied from the old copy instead of downloaded again. The old copy keeps working until the new one is complete, and is deleted only after the switch.
  - **Damage.** If the browser has cleared some files, the copy shows as damaged ("won't work offline") instead of available.
  - **Duplicates.** If the model is already in the normal seven-day model cache (see [gallery-asset-cache.md](gallery-asset-cache.md)), it is reused and that duplicate is removed.
- **`public/sw.js`** is a service worker, registered when Settings → Offline is opened. It does nothing until a complete copy exists.
  - **Pages** try the network first, with a 6-second limit, then fall back to the saved page. A server error (5xx) also falls back to the saved page.
  - **Other files** are served from the saved copy, including `Range` requests (206 responses), which Safari needs to play audio.
  - **Online, nothing saved:** everything goes to the network as before.
- **`src/lib/galleryAssetManager.ts`** looks for the model in the offline copy when its own cache has nothing fresh. It also falls back to the offline copy when a download fails, for example when *Try again* is pressed with no connection.
- **Remove offline copy** deletes every saved file and the pointer.

## Limitations

- **First visit needs internet**, and the copy belongs to the browser and device that downloaded it. A different browser, or a private window, starts empty.
- **Private windows** often have no service worker or very little storage. Settings says the browser can't save the gallery.
- **iPhone and iPad:** Safari can delete website data that hasn't been used for a few weeks. Adding AZANIA to the Home Screen makes this less likely; Settings says so. Not yet tested on a physical device.
- **Home page:** saved complete, including its hero, interior and close-up photos (since 29 Dec 2026), saved exactly as the page asks for them. If the page starts using a new photo, add it to `HOME_IMAGES` in `src/hooks/useOfflineGallery.ts`; the offline browser test fails if any home-page image doesn't load offline.
- **`npm run dev`** has no offline manifest, so Settings shows *Offline download isn't available on this version of the site*. Use a production build (`npm run build && npm start`).
- Only the music chosen when downloading is saved (the gallery playlist: all three tracks). Offline, the other tracks are marked *Not downloaded: unavailable offline* and can't be chosen, so nothing tries to play a missing file. A track with an unconfirmed licence is never downloaded. On a dead network the browser still reports as online (a broken Wi-Fi), the tracks can't be marked in advance; a missing one that is chosen fails once, Settings says it couldn't be loaded, and it isn't retried until the track changes or the connection returns.
- **Phones need HTTPS for offline:** the download uses a service worker, which browsers only allow on HTTPS or `localhost`. Over a local network address (`http://192.168…`) the Offline section says offline saving isn't available. Test it on a phone through an HTTPS preview deployment.
- The service worker never caches React Server Component requests (`_rsc`). Offline navigation between pages is full page loads, which work.

## Testing

- `npm test` (`tests/offlinePack.test.mjs`) covers the plan and sizes, complete-only availability, resume after interruption, wrong-size files, refusal for low storage, the disk filling up, safe updates (the old copy keeps working until the new one is complete), reuse of the model cache, damaged copies, offline status and removal. `tests/galleryAssetManager.test.mjs` covers the model loader falling back to the offline copy.
- `tests/browser/offline.browser.mjs` (part of `npm run test:browser`, desktop and phone) does the real flow:
  1. Shows the size. Refuses with a 4 MB storage quota (skipped when Chrome ignores the test quota; the unit tests cover it).
  2. Downloads with progress, stops part-way, checks that the copy is not available, and retries.
  3. Closes Chrome and opens it again with the same profile and every network connection cut (a proxy that doesn't exist).
  4. Enters the gallery and opens an exhibit: image, history text and audio guide.
  5. With the gallery playlist chosen before downloading: checks the size includes its three tracks; offline, that they are saved, that the playlist plays and moves on to the next track, and that Settings → Sound marks the tracks that weren't downloaded.
  6. Checks every image on the home page loads, then Remove.

  Passed on desktop and phone emulation, 28 Dec 2026, against a build using the hosted model.
