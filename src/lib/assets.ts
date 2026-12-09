import { ASSET_VERSIONS } from "./assetVersions.generated";

export const ASSET_BASE_URL =
  "https://assets.randgfoods.com";

export const ASSETS = {
  gallery: `${ASSET_BASE_URL}/models/gallery/Virtual_Gallery_Final.glb`,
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
