"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LOCAL_ASSETS, versioned } from "@/lib/assets";
import { galleryAssetManager, GALLERY_MODEL_CACHE } from "@/lib/galleryAsset";
import {
  downloadPack,
  MANIFEST_URL,
  OFFLINE_UPDATED_EVENT,
  OfflineDownloadError,
  OfflineStorageError,
  planPack,
  readPackStatus,
  removePack,
  type OfflineManifest,
  type PackPlan,
  type PackProgress,
  type PackSelection,
  type PackStatus,
} from "@/lib/offlinePack";
import { exhibits, exhibitTextUrl } from "@/src/data/exhibits";
import { PLAYABLE_TRACKS } from "@/src/data/music";
import { studies } from "@/src/data/studies";

export type OfflineState =
  | "checking"
  /** No service worker or Cache Storage (e.g. some private windows). */
  | "unsupported"
  /** The site's file list isn't reachable (offline with nothing saved, or a dev server). */
  | "unavailable"
  | "none"
  | "partial"
  | "downloading"
  | "available"
  | "damaged"
  | "error";

/**
 * The home page's own photos (hero, interior, close-up), exactly as the page
 * requests them, so it isn't left with empty spaces offline. Its paintings are
 * part of the gallery already. Keep in step with
 * Intro.tsx (versioned hero sizes), Entrance.tsx, CloserLook.tsx and
 * app/page.tsx; the offline browser test checks every image loads.
 */
const HOME_HERO = ["tall-720", "tall-1080", "wide-1600", "wide-2560"].flatMap((size) =>
  ["avif", "jpg"].map((type) => versioned(`/images/hero/gallery-${size}.${type}`)),
);
const HOME_IMAGES = [
  ...HOME_HERO,
  "/images/hero/gallery-space-card.jpg",
  "/images/gallery-interior.jpg",
  "/images/exhibit-portrait-context.jpg",
  // Object previews the home page shows; not all are gallery exhibits.
  ...studies.map((study) => study.image),
];

/**
 * Everything the gallery shows, from the same data it renders, so the
 * download can never miss an image or include a guessed file.
 */
function gallerySelection(includeNarration: boolean, musicIds: string[]): PackSelection {
  const art = new Set<string>([LOCAL_ASSETS.skybox, "/favicon.ico", ...HOME_IMAGES]);
  const narration = new Set<string>();
  for (const exhibit of exhibits) {
    if (exhibit.image) art.add(exhibit.image);
    if (exhibit.historyFile) art.add(exhibitTextUrl(exhibit.historyFile));
    if (exhibit.audio) narration.add(exhibit.audio.src);
  }
  return {
    documents: ["/gallery", "/"],
    art: [...art],
    narration: [...narration],
    // Only approved tracks can be downloaded.
    music: PLAYABLE_TRACKS.map((track) => ({ id: track.id, url: versioned(track.path) })),
    includeNarration,
    musicIds,
  };
}

function supported() {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext &&
    "serviceWorker" in navigator &&
    typeof caches !== "undefined"
  );
}

async function registerWorker() {
  const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  return registration;
}

async function tellWorker() {
  window.dispatchEvent(new Event(OFFLINE_UPDATED_EVENT));
  const registration = await navigator.serviceWorker.getRegistration("/");
  registration?.active?.postMessage({ type: "azania-offline-changed" });
}

export function useOfflineGallery({
  includeNarration,
  musicIds,
}: {
  includeNarration: boolean;
  musicIds: string[];
}) {
  const [state, setState] = useState<OfflineState>("checking");
  const [status, setStatus] = useState<PackStatus>({ state: "none" });
  const [manifest, setManifest] = useState<OfflineManifest | null>(null);
  const [progress, setProgress] = useState<PackProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [online, setOnline] = useState(true);
  const abort = useRef<AbortController | null>(null);

  const musicKey = musicIds.join(",");
  const plan: PackPlan | null = useMemo(
    () =>
      manifest
        ? planPack(manifest, gallerySelection(includeNarration, musicKey ? musicKey.split(",") : []))
        : null,
    [manifest, includeNarration, musicKey],
  );

  const refresh = useCallback(async () => {
    if (!supported()) {
      setState("unsupported");
      return;
    }
    let latest: OfflineManifest | null = null;
    try {
      const response = await fetch(MANIFEST_URL, { cache: "no-cache" });
      if (response.ok) latest = (await response.json()) as OfflineManifest;
    } catch {
      latest = null;
    }
    setManifest(latest);
    const current = await readPackStatus(caches, latest);
    setStatus(current);
    if (current.state === "available") {
      // A saved copy needs its worker; make sure it is (still) registered.
      void registerWorker().catch(() => undefined);
      void navigator.storage?.persisted?.().then(setPersisted, () => undefined);
    }
    setState(
      current.state === "none"
        ? latest
          ? "none"
          : "unavailable"
        : current.state,
    );
  }, []);

  useEffect(() => {
    void refresh();
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
      abort.current?.abort();
    };
  }, [refresh]);

  const download = useCallback(async () => {
    if (!plan || !supported()) return;
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setError(null);
    setState("downloading");
    setProgress({ phase: "checking", doneBytes: 0, totalBytes: plan.totalBytes, doneFiles: 0, totalFiles: plan.items.length, reusedBytes: 0 });
    try {
      // Ask the browser to keep the copy even when storage runs low. Some
      // browsers decide without asking; the answer is shown to the visitor.
      const keep = await navigator.storage?.persist?.().catch(() => false);
      setPersisted(keep ?? null);
      await registerWorker();
      const snapshot = galleryAssetManager.getSnapshot();
      await downloadPack(
        plan,
        {
          fetch: window.fetch.bind(window),
          caches,
          storage: navigator.storage,
          modelInMemory: () =>
            snapshot.phase === "ready" && snapshot.sourceUrl?.startsWith("blob:")
              ? snapshot.sourceUrl
              : null,
          modelCacheName: GALLERY_MODEL_CACHE,
        },
        {
          onProgress: setProgress,
          signal: controller.signal,
          includes: { narration: includeNarration, music: musicKey ? musicKey.split(",") : [] },
        },
      );
      await tellWorker();
      await refresh();
    } catch (failure) {
      if (failure instanceof DOMException && failure.name === "AbortError") {
        setError("Download stopped. What was saved is kept: choose Retry to continue.");
      } else if (failure instanceof OfflineStorageError) {
        const mb = (bytes: number) => `${Math.ceil(bytes / 1e6)} MB`;
        setError(
          failure.neededBytes
            ? `${failure.message} It needs about ${mb(failure.neededBytes)}; about ${mb(failure.availableBytes)} is free for this site. Free some space, or leave out audio, and try again.`
            : `${failure.message} Free some space, or leave out audio, and try again.`,
        );
      } else if (failure instanceof OfflineDownloadError) {
        setError(failure.message);
      } else {
        setError("The download couldn’t finish. What was saved is kept: choose Retry to continue.");
      }
      await refresh();
      setState("error");
    } finally {
      if (abort.current === controller) abort.current = null;
    }
  }, [plan, includeNarration, musicKey, refresh]);

  const cancel = useCallback(() => abort.current?.abort(), []);

  const remove = useCallback(async () => {
    abort.current?.abort();
    await removePack(caches);
    await tellWorker().catch(() => undefined);
    setProgress(null);
    setError(null);
    await refresh();
  }, [refresh]);

  return { state, status, plan, progress, error, persisted, online, download, cancel, remove, refresh };
}
