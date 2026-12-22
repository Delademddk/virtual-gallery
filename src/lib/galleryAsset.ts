import { ASSETS } from "./assets";
import { GalleryAssetManager } from "./galleryAssetManager";

export const galleryAssetManager = new GalleryAssetManager({
  modelUrl: ASSETS.gallery,
});

export const preloadGalleryAsset = galleryAssetManager.load;
export const retryGalleryAsset = galleryAssetManager.retry;
export const reportGalleryAssetParseFailure =
  galleryAssetManager.reportParseFailure;

