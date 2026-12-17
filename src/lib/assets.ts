import { ASSET_VERSIONS } from "./assetVersions.generated";
import hostedAssets from "./hostedAssets.json";

/**
 * Large files kept on the external asset host (repository policy: they stay
 * out of git). src/lib/hostedAssets.json records each URL with its exact size
 * and ETag, so `npm run check:hosted-assets` can confirm the deployed code
 * points at the intended upload. Publish a changed model under a new file
 * name, never by overwriting (see docs/ci-cd.md#3d-asset-delivery).
 */
export const ASSETS = {
  // NEXT_PUBLIC_GALLERY_MODEL_URL is only for automated tests, which build
  // with a small fixture room. Never set it for staging or production.
  gallery: process.env.NEXT_PUBLIC_GALLERY_MODEL_URL || hostedAssets.gallery.url,
};

/**
 * Adds `?v=<content hash>` to a file in public/ (see scripts/asset-versions.mjs),
 * so it can be cached for a year and still update when the file changes.
 * Unknown paths are returned unchanged.
 */
export function versioned(path: string) {
  let key = path;
  try {
    key = decodeURI(path);
  } catch {
    // Keep the path as given.
  }
  const hash = ASSET_VERSIONS[key];
  return hash ? `${path}?v=${hash}` : path;
}

export const LOCAL_ASSETS = {
  skybox: versioned("/environments/skybox/rural_asphalt_road_4k.jpg"),
  /** Drop the MP3 in public/audio/ (see Lois-Member-8 background music handoff). */
  galleryMusic: versioned("/audio/aexbeats-safe_free-afro-beat-485507.mp3"),
};
