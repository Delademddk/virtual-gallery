"use client";

import { useSyncExternalStore } from "react";
import { galleryAssetManager } from "@/lib/galleryAsset";
import type { GalleryAssetSnapshot } from "@/lib/galleryAssetManager";

const serverSnapshot: GalleryAssetSnapshot = {
  phase: "idle",
  modelUrl: galleryAssetManager.getSnapshot().modelUrl,
  sourceUrl: null,
  source: null,
  loadedBytes: 0,
  totalBytes: 0,
  cacheLookupMs: null,
  downloadMs: null,
  networkRequestCount: 0,
  error: null,
};

export function useGalleryAsset() {
  return useSyncExternalStore(
    galleryAssetManager.subscribe,
    galleryAssetManager.getSnapshot,
    () => serverSnapshot,
  );
}

