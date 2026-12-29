import { ASSETS } from "./assets";
import { GalleryAssetManager } from "./galleryAssetManager";
import { findOfflineModel } from "./offlinePack";

export const galleryAssetManager = new GalleryAssetManager({
  modelUrl: ASSETS.gallery,
  findOffline: (url) =>
    typeof caches === "undefined" ? Promise.resolve(undefined) : findOfflineModel(caches, url),
});

/** The model's cache in normal (online) use; the offline copy replaces it. */
export const GALLERY_MODEL_CACHE = "azania-gallery-glb-v1";

export const preloadGalleryAsset = galleryAssetManager.load;
export const retryGalleryAsset = galleryAssetManager.retry;
export const reportGalleryAssetParseFailure =
  galleryAssetManager.reportParseFailure;

