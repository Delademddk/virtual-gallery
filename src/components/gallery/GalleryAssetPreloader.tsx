"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { preloadGalleryAsset } from "@/lib/galleryAsset";

type NetworkInformation = { saveData?: boolean; effectiveType?: string };

/** Save-Data or a slow connection: never start a large download speculatively. */
function constrainedConnection() {
  const connection = (navigator as Navigator & { connection?: NetworkInformation })
    .connection;
  if (!connection) return false;
  return Boolean(connection.saveData) || /(^|-)(2g|3g)$/.test(connection.effectiveType ?? "");
}

function start() {
  void preloadGalleryAsset().catch(() => {
    // Background failures stay isolated from the current page. The gallery
    // presents the shared error and retry action if the visitor opens it.
  });
}

/**
 * Starts the gallery model download (deduplicated, cached by
 * galleryAssetManager):
 * - on /gallery, straight away;
 * - elsewhere, only when the visitor shows intent — pointing at, focusing or
 *   touching a link to the gallery — and never on Save-Data or 2G/3G
 *   connections. The homepage itself never triggers the download.
 */
export default function GalleryAssetPreloader() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname?.startsWith("/gallery")) {
      start();
      return;
    }
    if (constrainedConnection()) return;
    const onIntent = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!target.closest('a[href^="/gallery"]')) return;
      start();
      remove();
    };
    const events = ["pointerover", "focusin", "touchstart"] as const;
    const remove = () =>
      events.forEach((name) => document.removeEventListener(name, onIntent));
    events.forEach((name) =>
      document.addEventListener(name, onIntent, { passive: true }),
    );
    return remove;
  }, [pathname]);

  return null;
}
