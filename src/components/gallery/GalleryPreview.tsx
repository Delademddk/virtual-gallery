"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  HelpCircle,
  X,
  Map as MapIcon,
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  Images,
  MousePointer2,
  Settings as SettingsIcon,
  Volume2,
  VolumeX,
  Download,
} from "lucide-react";
import { useProgress } from "@react-three/drei";
import GalleryMap from "./GalleryMap";
import type { TourStop, TravelRequest } from "../three/controls/tourStops";
import TouchMovement from "./TouchMovement";
import type { NavigationInput } from "../three/controls/FirstPerson";
import { findExhibit } from "@/src/data/exhibits";
import ExhibitView from "./ExhibitView";
import GalleryGuide, {
  guideSeen,
  rememberGuide,
  type GuideDevice,
} from "./GalleryGuide";
import ControlHint, {
  controlHintDone,
  rememberControlHint,
  type HintDevice,
} from "./ControlHint";
import GallerySettings, { type SettingsSection } from "./GallerySettings";
import { galleryAudio } from "@/lib/galleryAudio";
import { DEFAULT_MUSIC_TRACK, swayAllowed } from "@/lib/galleryPreferences";
import { useMusicQueue } from "@/src/hooks/useMusicAvailability";
import {
  preferenceStore,
  useGalleryPreferences,
  useReducedMotion,
} from "@/src/hooks/useGalleryPreferences";
import {
  reportGalleryAssetParseFailure,
  retryGalleryAsset,
} from "@/lib/galleryAsset";
import type { GalleryAssetSnapshot } from "@/lib/galleryAssetManager";
import { useGalleryAsset } from "@/src/hooks/useGalleryAsset";
const Scene = dynamic(() => import("@/src/components/three/GalleryScene"), {
  ssr: false,
});

const TOUCH_CONTROLS_QUERY = "(hover: none) and (pointer: coarse)";
const FINE_POINTER_QUERY = "(pointer: fine)";

function GallerySidePanel({
  closeLabel,
  onClose,
  children,
  footer,
}: {
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <aside className="gallery-panel">
      <button
        className="dialog-close"
        aria-label={closeLabel}
        onClick={onClose}
      >
        <X size={22} />
      </button>
      <div className="gallery-panel__body">{children}</div>
      <div className="gallery-panel__footer">{footer}</div>
    </aside>
  );
}

function formatBytes(bytes: number) {
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** Byte progress comes from the one application-wide streamed request. */
function LoadingProgress({ asset }: { asset: GalleryAssetSnapshot }) {
  const loaded = useProgress((state) => state.loaded);
  const total = useProgress((state) => state.total);
  const downloading = asset.phase === "downloading";
  const fraction = asset.totalBytes
    ? Math.min(1, asset.loadedBytes / asset.totalBytes)
    : asset.phase === "ready" || asset.phase === "preparing"
      ? 1
      : 0;
  const progress = Math.round(fraction * 100);
  const label =
    asset.phase === "checking-cache"
      ? "Checking for a saved gallery…"
      : downloading
        ? asset.totalBytes
          ? `Downloading ${formatBytes(asset.loadedBytes)} of ${formatBytes(asset.totalBytes)}.`
          : `Downloading ${formatBytes(asset.loadedBytes)}.`
        : asset.source === "persistent-cache"
          ? "Preparing the room…"
          : "Model ready. Preparing the room…";
  return (
    <>
      <span
        className="gallery-progress"
        role="progressbar"
        aria-label="Gallery loading progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={asset.totalBytes ? progress : undefined}
        style={{ "--progress": fraction } as CSSProperties}
      >
        <span />
      </span>
      <span>
        {label}{" "}
        <span className="gallery-progress-label" aria-hidden="true">
          {asset.phase === "ready" && total
            ? `${loaded} / ${total} files`
            : asset.totalBytes
              ? `${progress}%`
              : ""}
        </span>
      </span>
    </>
  );
}

/** Mouse-look needs a fine pointer and the Pointer Lock API. */
function pointerLockAvailable() {
  return (
    typeof HTMLCanvasElement !== "undefined" &&
    "requestPointerLock" in HTMLCanvasElement.prototype &&
    matchMedia(FINE_POINTER_QUERY).matches &&
    !matchMedia(TOUCH_CONTROLS_QUERY).matches
  );
}

type LookMode = "mouse" | "drag";
/** What the visitor chose on the welcome screen. */
type EntryAction = "explore" | "drag" | "tour";

function supportsPointerLook() {
  const canvas = document.querySelector<HTMLCanvasElement>(
    ".gallery-canvas canvas",
  );
  return Boolean(
    canvas?.requestPointerLock &&
      matchMedia(FINE_POINTER_QUERY).matches &&
      !matchMedia(TOUCH_CONTROLS_QUERY).matches,
  );
}

function requestPointerLook(onFailure: () => void) {
  const canvas = document.querySelector<HTMLCanvasElement>(
    ".gallery-canvas canvas",
  );
  if (!supportsPointerLook() || !canvas?.requestPointerLock) return false;
  try {
    const request = canvas.requestPointerLock();
    void request.catch(onFailure);
    return true;
  } catch {
    onFailure();
    return false;
  }
}

export default function GalleryPreview() {
  const galleryAsset = useGalleryAsset();
  const input = useRef<NavigationInput>({
    move: { x: 0, y: 0 },
    look: { x: 0, y: 0 },
  });
  const preferences = useGalleryPreferences();
  const reducedMotion = useReducedMotion();
  const stableCamera = preferences.stableCamera || reducedMotion;
  const [entered, setEntered] = useState(false);
  const resumeButton = useRef<HTMLButtonElement>(null);
  // Mouse-look (pointer lock) or drag-to-look with a visible cursor.
  const [lookMode, setLookMode] = useState<LookMode>("mouse");
  const lookModeRef = useRef<LookMode>("mouse");
  lookModeRef.current = lookMode;
  const [, setLocked] = useState(false);
  // The feature guide; `action` runs when it ends (null: replayed from Help).
  const [guide, setGuide] = useState<{ action: EntryAction | null } | null>(
    null,
  );
  const [walking, setWalking] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  /** The controls hint: shown once per session when exploring starts. */
  const [hint, setHint] = useState<{ nudge: string | null } | null>(null);
  /** What the visitor has done so far this session (for contextual hints). */
  const done = useRef({ move: false, look: false, nudged: false });
  const [settings, setSettings] = useState<SettingsSection | null>(null);
  const [mouseNotice, setMouseNotice] = useState("");
  const [stops, setStops] = useState<TourStop[]>([]);
  const [mapOpen, setMapOpen] = useState(false);
  const [tourIndex, setTourIndex] = useState<number | null>(null);
  const [tourPlaying, setTourPlaying] = useState(false);
  const [tourMoving, setTourMoving] = useState(false);
  const [tourComplete, setTourComplete] = useState(false);
  const [travel, setTravel] = useState<TravelRequest | null>(null);
  const [currentStop, setCurrentStop] = useState<string | null>("entrance");
  const [position, setPosition] = useState<[number, number, number]>([
    0, 1.65, 6,
  ]);
  const serial = useRef(0);
  const [jumpKey, setJumpKey] = useState(0);
  const [tourNotice, setTourNotice] = useState("");
  const onCatalog = useCallback((items: TourStop[]) => setStops(items), []);
  const onPosition = useCallback(
    (point: [number, number, number]) => setPosition(point),
    [],
  );
  const onArrive = useCallback(
    (stopId: string, kind: TravelRequest["kind"]) => {
      setCurrentStop(stopId);
      setTravel(null);
      setTourMoving(false);
      if (kind === "jump") {
        if (lookModeRef.current === "mouse" && pointerLockAvailable()) {
          // Mouse-look resumes only from an explicit "Resume exploring".
          setWalking(false);
          setMouseNotice(
            "You’re at the viewing position. Choose Resume exploring to look around.",
          );
        } else {
          setWalking(true);
          setMouseNotice("You’re at the viewing position.");
        }
      }
    },
    [],
  );
  const onTravelError = useCallback((message: string) => {
    setTourNotice(message);
    setTourPlaying(false);
    setTourMoving(false);
    setTravel(null);
  }, []);
  const pause = useCallback(() => {
    setWalking(false);
    setTourPlaying(false);
  }, []);
  /**
   * Call from the visitor's click or key press: browsers only start audio
   * from a visitor's action. Whether music actually plays follows the
   * gallery state (see `musicWanted` below) and the Sound settings.
   */
  const playGalleryMusic = useCallback(() => {
    galleryAudio.setWanted(true);
    galleryAudio.unlock();
  }, []);
  // Denied, or the browser refused the request: show the controls with a
  // way to retry or switch to drag-to-look, never a half-working mouse-look.
  const pointerLockFailed = useCallback(() => {
    setLocked(false);
    setWalking(false);
    setMouseNotice(
      "The browser didn’t hand over the mouse. Choose Resume exploring to try again, or switch to drag-to-look.",
    );
  }, []);
  const pointerLockChanged = useCallback((isLocked: boolean) => {
    setLocked(isLocked);
    if (isLocked) setMouseNotice("");
  }, []);
  /**
   * Explore on foot. Only explicit actions call this (Start / Resume
   * exploring, Walk yourself, the guide's last step): it is the one place
   * that captures the mouse.
   */
  const startExplore = useCallback(
    (mode: LookMode) => {
      const mouse = mode === "mouse" && pointerLockAvailable();
      const touch = matchMedia(TOUCH_CONTROLS_QUERY).matches;
      setLookMode(mouse || touch ? mode : "drag");
      setEntered(true);
      setMapOpen(false);
      setHelp(false);
      setTourIndex(null);
      setTourPlaying(false);
      setTourMoving(false);
      setTravel(null);
      setTourComplete(false);
      setTourNotice("");
      setWalking(true);
      setSettings(null);
      if (!controlHintDone()) setHint({ nudge: null });
      setMouseNotice(
        mode === "mouse" && !mouse && !touch
          ? "Mouse capture isn’t available in this browser, so drag-to-look is on."
          : "",
      );
      playGalleryMusic();
      if (mouse) requestPointerLook(pointerLockFailed);
    },
    [playGalleryMusic, pointerLockFailed],
  );
  /**
   * After a panel closes: the camera stays where it was. Mouse-look visitors
   * get the controls (Resume exploring); others walk on with their cursor.
   */
  const returnFromPanel = useCallback(() => {
    if (lookModeRef.current === "mouse" && pointerLockAvailable()) {
      setWalking(false);
    } else {
      setWalking(true);
      playGalleryMusic();
    }
  }, [playGalleryMusic]);
  const [touchControls, setTouchControls] = useState(false);
  const touchControlsRef = useRef(false);
  touchControlsRef.current = touchControls;
  const [ready, setReady] = useState(false);
  const [sceneFailed, setSceneFailed] = useState(false);
  const [help, setHelp] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [exhibitIds, setExhibitIds] = useState<string[]>([]);
  const [hovered, setHovered] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const onReady = useCallback(() => {
    setSceneFailed(false);
    setReady(true);
  }, []);
  const onFailure = useCallback((error: unknown) => {
    setReady(false);
    setSceneFailed(true);
    reportGalleryAssetParseFailure(error);
  }, []);
  const retryLoading = useCallback(() => {
    setReady(false);
    setSceneFailed(false);
    void retryGalleryAsset().catch(() => {
      // The shared store exposes the error to this loading screen.
    });
  }, []);
  const failed = sceneFailed || galleryAsset.phase === "error";
  // Opening an exhibit pauses walking (which releases mouse lock) and the
  // tour. The camera is not moved, so closing returns to the same view.
  const onSelect = useCallback((id: string) => {
    const active = document.activeElement;
    opener.current =
      active instanceof HTMLElement && active.tagName !== "CANVAS" ? active : null;
    setWalking(false);
    setTourPlaying(false);
    setMapOpen(false);
    setHelp(false);
    setSettings(null);
    setHovered(null);
    setSelected(id);
  }, []);
  const onHover = useCallback((id: string | null) => setHovered(id), []);
  const onExhibits = useCallback((ids: string[]) => setExhibitIds(ids), []);
  const closeExhibit = useCallback(() => {
    const returnTo = opener.current;
    setSelected(null);
    if (tourIndex === null) returnFromPanel();
    if (returnTo?.isConnected)
      requestAnimationFrame(() => returnTo.focus({ preventScroll: true }));
  }, [tourIndex, returnFromPanel]);
  const goToStop = useCallback(
    (index: number, kind: TravelRequest["kind"]) => {
      const stop = stops[index];
      if (!stop) return;
      setEntered(true);
      setWalking(false);
      setMapOpen(false);
      setHelp(false);
      setSelected(null);
      setTourNotice("");
      setTourComplete(false);
      playGalleryMusic();
      const request = { serial: ++serial.current, stopId: stop.id, kind };
      setTravel(request);
      if (kind === "tour") {
        setTourIndex(index);
        setTourPlaying(true);
        setTourMoving(true);
      } else {
        setTourIndex(null);
        setTourPlaying(false);
        setJumpKey(request.serial);
      }
    },
    [stops, playGalleryMusic],
  );
  const beginTour = () => goToStop(0, "tour");
  const openMap = () => {
    pause();
    setHelp(false);
    setSettings(null);
    setSelected(null);
    setMapOpen(true);
  };
  const closeMap = useCallback(() => {
    setMapOpen(false);
    if (tourIndex === null) returnFromPanel();
  }, [tourIndex, returnFromPanel]);
  const openHelp = () => {
    pause();
    setMapOpen(false);
    setSettings(null);
    setSelected(null);
    setHelp(true);
  };
  const openSettings = (section: SettingsSection) => {
    pause();
    setMapOpen(false);
    setHelp(false);
    setSelected(null);
    setSettings(section);
  };
  const closeSettings = useCallback(() => {
    setSettings(null);
    if (entered && tourIndex === null) returnFromPanel();
  }, [entered, tourIndex, returnFromPanel]);
  const toggleMute = () => {
    preferenceStore.update({ musicMuted: !preferences.musicMuted });
    galleryAudio.unlock();
  };
  /** Help: show the controls hint again next time exploring starts. */
  const showHintAgain = () => {
    rememberControlHint(false);
    done.current = { move: false, look: false, nudged: false };
    setHelp(false);
    startExplore(lookMode);
  };
  const dismissHint = useCallback(() => {
    rememberControlHint(true);
    setHint(null);
  }, []);
  /** The visitor walked or looked around: the hint has done its job. */
  const onActivity = useCallback((kind: "move" | "look") => {
    done.current[kind] = true;
  }, []);
  const onFootstep = useCallback((strength: number) => galleryAudio.footstep(strength), []);
  const closeHelp = () => {
    setHelp(false);
    returnFromPanel();
  };
  const openExhibits = () => {
    const first = hovered ?? exhibitIds[0];
    if (first) onSelect(first);
  };
  const performEntry = (action: EntryAction) => {
    if (action === "tour") goToStop(0, "tour");
    else startExplore(action === "explore" ? "mouse" : "drag");
  };
  /** A welcome-screen choice. The first visit in a tab shows the guide first. */
  const chooseEntry = (action: EntryAction) => {
    setEntered(true);
    playGalleryMusic();
    if (action !== "tour") setLookMode(action === "explore" ? "mouse" : "drag");
    if (guideSeen()) performEntry(action);
    else setGuide({ action });
  };
  const endGuide = () => {
    rememberGuide();
    const action = guide?.action ?? null;
    setGuide(null);
    if (action) performEntry(action);
    // Replayed from Help: back to the controls, still paused.
  };
  const replayGuide = () => {
    setHelp(false);
    setWalking(false);
    setTourPlaying(false);
    setGuide({ action: null });
  };
  useEffect(() => {
    if (
      !tourPlaying ||
      tourMoving ||
      tourIndex === null ||
      mapOpen ||
      help ||
      selected !== null
    )
      return;
    const timer = window.setTimeout(() => {
      if (tourIndex + 1 < stops.length) goToStop(tourIndex + 1, "tour");
      else {
        setTourPlaying(false);
        setTourComplete(true);
      }
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [
    tourPlaying,
    tourMoving,
    tourIndex,
    mapOpen,
    help,
    selected,
    stops.length,
    goToStop,
  ]);
  // The hint leaves shortly after the visitor walks or looks around, or after
  // 12 s; either way it is not shown again this session (Help brings it back).
  // If they have only looked, or only walked, after a while one short
  // contextual line explains the other, once.
  useEffect(() => {
    if (!walking) return;
    const started = performance.now();
    const timer = window.setInterval(() => {
      const elapsed = performance.now() - started;
      const { move, look, nudged } = done.current;
      if (hint && !hint.nudge) {
        if ((move || look) && elapsed > 2500) dismissHint();
        else if (elapsed > 12000) dismissHint();
        return;
      }
      if (hint?.nudge) {
        if (move || elapsed > 30000) setHint(null);
        return;
      }
      if (!nudged && controlHintDone() && look && !move && elapsed > 20000) {
        done.current.nudged = true;
        setHint({
          nudge: touchControlsRef.current
            ? "To walk, drag the joystick at the bottom left."
            : "To walk, hold W A S D or the arrow keys.",
        });
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [walking, hint, dismissHint]);
  // Short notices ("You’re back at the entrance") fade after a few seconds.
  useEffect(() => {
    if (!mouseNotice || !walking) return;
    const timer = window.setTimeout(() => setMouseNotice(""), 6000);
    return () => window.clearTimeout(timer);
  }, [mouseNotice, walking]);
  useEffect(() => {
    if (
      entered &&
      !walking &&
      !help &&
      !mapOpen &&
      tourIndex === null &&
      selected === null &&
      !travel &&
      !guide &&
      !settings
    )
      resumeButton.current?.focus();
  }, [entered, walking, help, mapOpen, tourIndex, selected, travel, guide, settings]);
  const [pointerLockAvailableOnClient, setPointerLockAvailableOnClient] =
    useState(true);
  useEffect(() => setPointerLockAvailableOnClient(pointerLockAvailable()), []);
  useEffect(() => {
    const media = matchMedia(TOUCH_CONTROLS_QUERY);
    const sync = () => setTouchControls(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  const overlayOpen =
    help || selected !== null || mapOpen || guide !== null || settings !== null;
  // Music follows the visit: on while exploring, touring, viewing an exhibit,
  // the guide or Settings (so a new track can be heard); off on the paused
  // controls, Map and Help, and when leaving.
  const musicWanted =
    entered &&
    !failed &&
    !help &&
    !mapOpen &&
    (walking ||
      tourIndex !== null ||
      Boolean(travel) ||
      selected !== null ||
      guide !== null ||
      settings !== null);
  // The chosen track or playlist; offline, only tracks saved with the copy.
  const music = useMusicQueue();
  const musicQueue = music.queue;
  const musicMode = music.choice.kind === "playlist" ? "playlist" : "track";
  useEffect(() => {
    galleryAudio.configure({
      queue: musicQueue,
      mode: musicMode,
      volume: preferences.musicVolume,
      muted: preferences.musicMuted,
      background: preferences.narrationBackground,
    });
  }, [musicQueue, musicMode, preferences.musicVolume, preferences.musicMuted, preferences.narrationBackground]);
  const musicOn = music.choice.kind !== "none" && !preferences.musicMuted && !music.state.paused;
  useEffect(() => galleryAudio.setWanted(musicWanted), [musicWanted]);
  const musicLevel = useSyncExternalStore(
    galleryAudio.subscribe,
    galleryAudio.getLevel,
    () => "off",
  );
  // Leaving the gallery (another page, closing the tab) stops the music.
  useEffect(() => {
    const leave = () => galleryAudio.stop();
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, []);
  const canMouseLook = !touchControls && pointerLockAvailableOnClient;
  const hintDevice: HintDevice = touchControls
    ? "touch"
    : lookMode === "mouse" && canMouseLook
      ? "mouse-look"
      : "drag-look";
  const guideDevice: GuideDevice = touchControls
    ? "touch"
    : canMouseLook && (guide?.action === "explore" || (guide?.action !== "drag" && lookMode === "mouse"))
      ? "mouse-look"
      : "drag-look";
  return (
    <main
      data-music={musicLevel}
      className={`gallery-page${entered ? " gallery-page--entered" : ""}${
        overlayOpen ? " gallery-page--overlay" : ""
      }`}
    >
      <section
        className={`gallery-welcome${entered ? " gallery-welcome--entered" : ""}`}
        aria-label="Welcome to AZANIA"
        aria-hidden={entered}
        inert={entered}
      >
        <div className="gallery-welcome-top">
          <span>AZANIA / VIRTUAL GALLERY</span>
          <Link href="/">Back to website</Link>
        </div>
        <div className="gallery-welcome-content">
          <span className="gallery-welcome-kicker">
            AN INDEPENDENT PERSPECTIVE ON ART
          </span>
          <h1>AZANIA</h1>
          <p className="gallery-welcome-tagline">Art, beyond the frame.</p>
          <p className="gallery-welcome-description">
            A space for art, culture and the stories they carry.
            <br />
            Come curious. Take your time.
          </p>
          {ready && !failed ? (
            <div className="gallery-entry-options">
              <button
                className="gallery-enter-button gallery-enter-button--primary"
                onClick={() => chooseEntry("explore")}
              >
                Start exploring
              </button>
              <button
                className="gallery-enter-button"
                onClick={() => chooseEntry("tour")}
              >
                Show me around
              </button>
              {canMouseLook && (
                <button
                  className="gallery-enter-button"
                  onClick={() => chooseEntry("drag")}
                >
                  Use drag-to-look
                </button>
              )}
            </div>
          ) : (
            <button className="gallery-enter-button" disabled>
              {failed ? "Gallery unavailable" : "Preparing the gallery…"}
            </button>
          )}
          {ready && !failed && (
            <p className="gallery-entry-note">
              {touchControls
                ? "Walk with the joystick and drag to look. Tap Pause for the map, tour and help."
                : canMouseLook
                  ? "Start exploring hides the cursor for mouse-look. Press Esc at any time to show it and open the controls."
                  : "Walk with W A S D or the arrow keys and drag to look. Press Esc to open the controls."}
            </p>
          )}
          <button
            type="button"
            className="gallery-welcome-offline"
            onClick={() => setSettings("offline")}
          >
            <Download size={16} aria-hidden="true" />
            Download for offline use, sound and view settings
          </button>
          <div className="gallery-welcome-status" role="status">
            {failed ? (
              <>
                <span>The 3D space couldn’t load.</span>
                <button onClick={retryLoading}>Try again</button>
                <Link href="/#collection">Browse the collection</Link>
              </>
            ) : ready ? (
              <span>Your visit is ready.</span>
            ) : (
              <LoadingProgress asset={galleryAsset} />
            )}
          </div>
        </div>
        <div className="gallery-welcome-bottom">
          <span>GHANA / EVERYWHERE</span>
          <span>A NEW WAY OF SEEING.</span>
        </div>
      </section>
      <div className="gallery-canvas" aria-hidden={!entered}>
        {galleryAsset.sourceUrl ? (
          <Scene
            source={galleryAsset.sourceUrl}
            interactive
            walking={walking}
            input={input}
            onPause={pause}
            onPointerLockChange={pointerLockChanged}
            onPointerLockError={pointerLockFailed}
            resetKey={resetKey}
            fov={preferences.fov}
            sway={swayAllowed(preferences, reducedMotion)}
            stableCamera={stableCamera}
            onFootstep={preferences.footsteps ? onFootstep : undefined}
            onActivity={onActivity}
            active={
              !guide &&
              !help &&
              !mapOpen &&
              selected === null &&
              (!ready || walking || tourPlaying || travel?.kind === "jump")
            }
            travel={travel}
            touring={tourPlaying && !mapOpen && !help && selected === null}
            onCatalog={onCatalog}
            onArrive={onArrive}
            onTravelError={onTravelError}
            onPosition={onPosition}
            onReady={onReady}
            onSelect={onSelect}
            onHover={onHover}
            onExhibits={onExhibits}
            onFailure={onFailure}
          />
        ) : null}
      </div>
      <header className="gallery-header" hidden={!entered}>
        <Link href="/" aria-label="AZANIA home" className="small-logo">
          AZANIA®
        </Link>
        <span>THE GALLERY / WALKTHROUGH</span>
        <div>
          <button
            onClick={openMap}
            aria-expanded={mapOpen}
            aria-label="Gallery map"
            data-guide="map"
          >
            <MapIcon size={17} />
            <span className="gallery-nav-text">Map</span>
          </button>
          <button
            onClick={beginTour}
            disabled={!stops.length}
            aria-label="Start guided tour"
            data-guide="tour"
          >
            <Play size={17} />
            <span className="gallery-nav-text">Tour</span>
          </button>
          <button
            onClick={openExhibits}
            disabled={!exhibitIds.length}
            aria-label="Browse exhibits"
            data-guide="exhibits"
          >
            <Images size={17} />
            <span className="gallery-nav-text">Exhibits</span>
          </button>
          <button
            aria-label="Help"
            aria-expanded={help}
            onClick={() => (help ? closeHelp() : openHelp())}
          >
            <HelpCircle size={17} />
            <span className="gallery-nav-text">Help</span>
          </button>
          <button
            aria-label={musicOn ? "Mute music" : "Turn music on"}
            aria-pressed={!musicOn}
            className="gallery-header__sound"
            onClick={() => {
              if (musicOn) return toggleMute();
              if (music.choice.kind === "none")
                preferenceStore.update({ musicTrack: DEFAULT_MUSIC_TRACK, musicMuted: false });
              else if (preferences.musicMuted) preferenceStore.update({ musicMuted: false });
              // Also undoes a Pause from the playlist controls.
              galleryAudio.play();
            }}
          >
            {musicOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
            <span className="gallery-nav-text">Sound</span>
          </button>
          <button
            aria-label="Settings"
            aria-expanded={settings !== null}
            className="gallery-header__settings"
            onClick={() => (settings ? closeSettings() : openSettings("sound"))}
          >
            <SettingsIcon size={17} />
            <span className="gallery-nav-text">Settings</span>
          </button>
          {(walking || tourPlaying || guide) && (
            <button
              className="gallery-header__pause"
              onClick={pause}
              aria-label="Pause and show the controls"
              data-guide="pause"
            >
              <Pause size={17} />
              <span>Pause</span>
            </button>
          )}
          <Link href="/" aria-label="Leave gallery" className="gallery-header__leave">
            <ArrowLeft size={17} />
            <span className="gallery-nav-text">Leave gallery</span>
          </Link>
        </div>
      </header>
      {entered &&
        ready &&
        !failed &&
        !guide &&
        !help &&
        !mapOpen &&
        !settings &&
        tourIndex === null &&
        !travel &&
        selected === null &&
        (walking ? (
          <>
            {hint && (
              <ControlHint
                device={hintDevice}
                nudge={hint.nudge}
                onDismiss={hint.nudge ? () => setHint(null) : dismissHint}
              />
            )}
            {mouseNotice && (
              <div className="gallery-notice" role="status">
                {mouseNotice}
              </div>
            )}
            {hovered && findExhibit(hovered) && (
              <div className="exhibit-hover-hint" role="status">
                <strong>{findExhibit(hovered)?.title}</strong>
                <span>
                  Discover its story ·{" "}
                  {touchControls ? "tap it" : "click or press Enter"}
                </span>
              </div>
            )}
            {touchControls ? <TouchMovement input={input} /> : null}
          </>
        ) : (
          <section className="gallery-controls" aria-labelledby="gallery-controls-title">
            <div className="gallery-controls__card">
              <span className="gallery-pause-kicker">PAUSED</span>
              <h2 id="gallery-controls-title">Gallery controls</h2>
              {(mouseNotice || tourNotice) && (
                <p className="gallery-controls__notice" role="status">
                  {tourNotice || mouseNotice}
                </p>
              )}
              <button
                ref={resumeButton}
                className="gallery-enter-button gallery-enter-button--primary gallery-controls__resume"
                onClick={() => startExplore(lookMode)}
              >
                Resume exploring
              </button>
              <p className="gallery-controls__mode">
                {touchControls
                  ? "Joystick to walk, drag to look."
                  : lookMode === "mouse" && canMouseLook
                    ? "Mouse-look: the cursor hides. Press Esc to bring it back."
                    : "Drag-to-look: the cursor stays visible."}
              </p>
              <div className="gallery-controls__grid">
                <button onClick={openMap}>
                  <MapIcon size={18} /> Map
                </button>
                <button onClick={beginTour} disabled={!stops.length}>
                  <Play size={18} /> Tour
                </button>
                <button onClick={openExhibits} disabled={!exhibitIds.length}>
                  <Images size={18} /> Exhibits
                </button>
                <button onClick={openHelp}>
                  <HelpCircle size={18} /> Help
                </button>
                <button onClick={() => openSettings("sound")} className="gallery-controls__settings">
                  <SettingsIcon size={18} /> Settings: sound, view, offline
                </button>
              </div>
              <div className="gallery-pause-secondary">
                {canMouseLook && (
                  <button
                    aria-pressed={lookMode === "drag"}
                    onClick={() => {
                      setLookMode(lookMode === "mouse" ? "drag" : "mouse");
                      setMouseNotice("");
                    }}
                  >
                    <MousePointer2 size={15} />
                    {lookMode === "mouse" ? "Use drag-to-look" : "Use mouse-look"}
                  </button>
                )}
                <button
                  onClick={() => {
                    setResetKey((key) => key + 1);
                    setCurrentStop("entrance");
                    setMouseNotice("You’re back at the entrance.");
                  }}
                >
                  Return to entrance
                </button>
                <Link href="/">Leave gallery</Link>
              </div>
            </div>
          </section>
        ))}
      {jumpKey > 0 && (
        <div
          key={jumpKey}
          className="gallery-view-transition"
          aria-hidden="true"
        />
      )}
      {mapOpen && (
        <GalleryMap
          stops={stops}
          currentId={currentStop}
          position={position}
          onClose={closeMap}
          onVisit={(index) => goToStop(index, "jump")}
          onTour={beginTour}
        />
      )}
      {tourIndex !== null && !mapOpen && !help && selected === null && (
        <section className="gallery-tour-bar" aria-label="Guided tour">
          <div className="gallery-tour-caption" aria-live="polite">
            <span>
              GUIDED TOUR · {tourIndex + 1} OF {stops.length}
            </span>
            <h2>{stops[tourIndex]?.title}</h2>
            <p>
              {tourNotice ||
                (tourComplete
                  ? "Tour complete. Keep exploring at your own pace."
                  : !tourPlaying
                    ? "Tour paused. Continue when you’re ready."
                    : tourMoving
                      ? "Making our way to the display…"
                      : "Take a closer look. We’ll continue shortly.")}
            </p>
          </div>
          <div className="gallery-tour-actions">
            <button
              aria-label="Previous tour stop"
              disabled={tourIndex === 0}
              onClick={() => goToStop(tourIndex - 1, "tour")}
            >
              <ChevronLeft size={20} />
            </button>
            <button
              aria-label={
                tourComplete
                  ? "Restart guided tour"
                  : tourPlaying
                    ? "Pause tour"
                    : "Resume tour"
              }
              onClick={() =>
                tourComplete ? beginTour() : setTourPlaying((value) => !value)
              }
            >
              {tourPlaying ? <Pause size={20} /> : <Play size={20} />}
            </button>
            <button
              aria-label="Next tour stop"
              disabled={tourIndex === stops.length - 1}
              onClick={() => goToStop(tourIndex + 1, "tour")}
            >
              <ChevronRight size={20} />
            </button>
            <button
              className="gallery-tour-manual"
              onClick={() => startExplore(lookMode)}
            >
              Walk yourself
            </button>
          </div>
        </section>
      )}
      {tourNotice && tourIndex === null && !mapOpen && (
        <div className="gallery-navigation-notice" role="status">
          {tourNotice}
        </div>
      )}
      {help && (
        <GallerySidePanel
          closeLabel="Close help"
          onClose={closeHelp}
          footer={
            <button
              className="pill-button gallery-panel__cta"
              onClick={closeHelp}
            >
              Back to the room <ArrowUpRight size={18} />
            </button>
          }
        >
          <span className="eyebrow">HOW TO EXPLORE</span>
          <h1>A space to explore.</h1>
          {touchControls ? (
            <p>
              Drag the joystick to walk and drag the scene with another finger
              to look. Tap Pause for the map, tour, exhibits and help.
            </p>
          ) : (
            <>
              <p>
                Walk with W A S D or the arrow keys. With mouse-look the cursor
                hides and the mouse turns your view; press Escape at any time
                to show the cursor, stop walking and open the controls, then
                choose Resume exploring.
              </p>
              <p>
                Prefer to keep the cursor? Choose drag-to-look in the controls:
                hold the mouse button and drag the scene to look.
              </p>
            </>
          )}
          <p>
            Walls and displays block your path. Select a painting or object
            {touchControls ? "" : ", or press Enter when its name appears,"} to
            read its story and play its audio guide where one is available.
          </p>
          <div className="gallery-help-actions">
            <button className="underlined-link" onClick={replayGuide}>
              Replay the guide
            </button>
            <button className="underlined-link" onClick={showHintAgain}>
              Show the controls hint again
            </button>
            <button className="underlined-link" onClick={() => openSettings("sound")}>
              Settings: sound, view, offline
            </button>
            <button
              className="underlined-link"
              aria-pressed={touchControls}
              onClick={() => setTouchControls((value) => !value)}
            >
              {touchControls
                ? "Hide on-screen joystick"
                : "Show on-screen joystick"}
            </button>
          </div>
        </GallerySidePanel>
      )}
      {selected !== null && (
        <ExhibitView
          ids={exhibitIds}
          currentId={selected}
          onChange={setSelected}
          onClose={closeExhibit}
        />
      )}
      {settings && (
        <GallerySettings
          section={settings}
          reducedMotion={reducedMotion}
          onClose={entered ? closeSettings : () => setSettings(null)}
        />
      )}
      {guide && (
        <>
          {touchControls && (
            <div inert>
              <TouchMovement input={input} />
            </div>
          )}
          <GalleryGuide
            device={guideDevice}
            finishLabel={
              guide.action === "tour"
                ? "Start the tour"
                : guide.action
                  ? "Start exploring"
                  : "Done"
            }
            onFinish={endGuide}
            onSkip={endGuide}
          />
        </>
      )}
      <span className="gallery-build-note" hidden={!entered}>
        AZANIA / EXHIBITION IN DEVELOPMENT
      </span>
    </main>
  );
}
