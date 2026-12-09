"use client";

import { useEffect } from "react";
import { preloadGalleryAsset } from "@/lib/galleryAsset";

export default function GalleryAssetPreloader() {
  useEffect(() => {
    void preloadGalleryAsset().catch(() => {
      // Background failures stay isolated from the current page. The gallery
      // presents the shared error and retry action if the visitor opens it.
    });
  }, []);

  return null;
}

