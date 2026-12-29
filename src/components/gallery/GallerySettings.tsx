"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  CheckCircle2,
  Download,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  GALLERY_PLAYLIST,
  MUSIC_TRACKS,
  PLAYLIST_ID,
  resolveMusic,
  type MusicTrack,
} from "@/src/data/music";
import { useMusicQueue } from "@/src/hooks/useMusicAvailability";
import { versioned } from "@/lib/assets";
import { FOV_RANGE } from "@/lib/galleryPreferences";
import { galleryAudio } from "@/lib/galleryAudio";
import { preferenceStore, useGalleryPreferences } from "@/src/hooks/useGalleryPreferences";
import { useOfflineGallery } from "@/src/hooks/useOfflineGallery";

export type SettingsSection = "sound" | "view" | "offline";

const mb = (bytes: number) => `${(bytes / 1e6).toFixed(bytes < 10e6 ? 1 : 0)} MB`;

function Section({
  id,
  title,
  children,
}: {
  id: SettingsSection;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="gallery-settings__section" id={`settings-${id}`} aria-labelledby={`settings-${id}-title`}>
      <h2 id={`settings-${id}-title`}>{title}</h2>
      {children}
    </section>
  );
}

function SoundSettings() {
  const preferences = useGalleryPreferences();
  const volumeId = useId();
  const music = useMusicQueue();
  const { availability, choice, missing } = music;
  const playlist = resolveMusic(PLAYLIST_ID).tracks;
  const playlistPlayable = playlist.some((track) => availability.playable(track.id));
  const set = preferenceStore.update;
  // Every control here is a visitor action: music may start.
  const change = (patch: Parameters<typeof set>[0]) => {
    set(patch);
    galleryAudio.unlock();
  };
  return (
    <Section id="sound" title="Sound">
      {missing.length > 0 && (
        <p className="gallery-settings__warn" role="status">
          {missing.length === choice.tracks.length
            ? `You’re offline and ${choice.kind === "playlist" ? "the playlist’s tracks weren’t" : `“${missing[0].title}” wasn’t`} downloaded, so no music plays. Choose a downloaded track, or connect to the internet.`
            : `You’re offline: ${listTitles(missing)} ${missing.length === 1 ? "wasn’t" : "weren’t"} downloaded, so the playlist skips ${missing.length === 1 ? "it" : "them"}.`}
        </p>
      )}
      <fieldset className="gallery-settings__group">
        <legend>Background music</legend>
        <label className={`gallery-settings__choice${playlistPlayable ? "" : " is-unavailable"}`}>
          <input
            type="radio"
            name="music-track"
            value={PLAYLIST_ID}
            disabled={!playlistPlayable}
            checked={preferences.musicTrack === PLAYLIST_ID}
            onChange={() => change({ musicTrack: PLAYLIST_ID, musicMuted: false })}
          />
          <span>
            <strong>{GALLERY_PLAYLIST.title}</strong>
            {!playlistPlayable && (
              <small className="gallery-settings__status is-pending">
                Not downloaded: unavailable offline.
              </small>
            )}
            <small>
              {listTitles(playlist)}, one after another, then from the start again.
            </small>
          </span>
        </label>
        {/* Right under the playlist, so its controls are in reach on a phone. */}
        {choice.kind === "playlist" && <NowPlaying tracks={choice.tracks} />}
        {MUSIC_TRACKS.map((track) => {
          const offlineMissing = !track.disabled && !availability.playable(track.id);
          const failed = !track.disabled && availability.failed.includes(versioned(track.path));
          return (
            <label
              key={track.id}
              className={`gallery-settings__choice${track.disabled || offlineMissing ? " is-unavailable" : ""}`}
            >
              <input
                type="radio"
                name="music-track"
                value={track.id}
                disabled={Boolean(track.disabled) || offlineMissing}
                checked={!track.disabled && preferences.musicTrack === track.id}
                onChange={() => change({ musicTrack: track.id, musicMuted: false })}
              />
              <span>
                <strong>{track.title}</strong>
                {track.disabled ? (
                  <small className="gallery-settings__status is-pending">{track.disabled}</small>
                ) : offlineMissing ? (
                  <small className="gallery-settings__status is-pending">
                    Not downloaded: unavailable offline.
                  </small>
                ) : availability.downloaded(track.id) ? (
                  <small className="gallery-settings__status">Saved for offline use.</small>
                ) : null}
                {failed && (
                  <small className="gallery-settings__status is-pending" role="status">
                    This track couldn’t be loaded, so it is skipped. Check your connection, or
                    choose another track.
                  </small>
                )}
                <small>{track.description}</small>
                <small className="gallery-settings__credit">
                  {track.credit}{" "}
                  <span className={track.licencePending ? "is-pending" : undefined}>
                    Licence: {track.licence}
                  </span>
                  {track.sourceUrl && (
                    <> · <a href={track.sourceUrl} target="_blank" rel="noopener noreferrer">Source</a></>
                  )}
                  {track.licenceUrl && (
                    <> · <a href={track.licenceUrl} target="_blank" rel="noopener noreferrer">Licence details</a></>
                  )}
                </small>
              </span>
            </label>
          );
        })}
        <label className="gallery-settings__choice">
          <input
            type="radio"
            name="music-track"
            value="none"
            checked={preferences.musicTrack === "none"}
            onChange={() => change({ musicTrack: "none" })}
          />
          <span>
            <strong>No music</strong>
            <small>Only audio guides, when you play them.</small>
          </span>
        </label>
      </fieldset>


      <div className="gallery-settings__row">
        <label htmlFor={volumeId}>Music volume</label>
        <output htmlFor={volumeId}>
          {preferences.musicMuted ? "Muted" : `${Math.round(preferences.musicVolume * 100)}%`}
        </output>
      </div>
      <div className="gallery-settings__inline">
        <input
          id={volumeId}
          type="range"
          min={0}
          max={100}
          step={5}
          value={Math.round(preferences.musicVolume * 100)}
          aria-valuetext={`${Math.round(preferences.musicVolume * 100)} percent`}
          onChange={(e) => change({ musicVolume: Number(e.target.value) / 100, musicMuted: false })}
        />
        <button
          type="button"
          className="gallery-settings__button"
          aria-pressed={preferences.musicMuted}
          onClick={() => change({ musicMuted: !preferences.musicMuted })}
        >
          {preferences.musicMuted ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
          {preferences.musicMuted ? "Unmute" : "Mute"}
        </button>
      </div>

      <fieldset className="gallery-settings__group">
        <legend>During audio guides</legend>
        <label className="gallery-settings__choice">
          <input
            type="radio"
            name="narration-background"
            checked={preferences.narrationBackground === "music"}
            onChange={() => change({ narrationBackground: "music" })}
          />
          <span>
            <strong>Quiet music underneath</strong>
            <small>The music drops while the guide speaks and returns afterwards.</small>
          </span>
        </label>
        <label className="gallery-settings__choice">
          <input
            type="radio"
            name="narration-background"
            checked={preferences.narrationBackground === "narration-only"}
            onChange={() => change({ narrationBackground: "narration-only" })}
          />
          <span>
            <strong>Narration only</strong>
            <small>The music pauses while a guide plays.</small>
          </span>
        </label>
      </fieldset>
      <p className="gallery-settings__note">
        The Mansa Musa guide already has music in its recording, so the gallery music always
        pauses for it.
      </p>
    </Section>
  );
}

function ViewSettings({ reducedMotion }: { reducedMotion: boolean }) {
  const preferences = useGalleryPreferences();
  const fovId = useId();
  const set = preferenceStore.update;
  const stable = preferences.stableCamera || reducedMotion;
  return (
    <Section id="view" title="View and walking">
      <div className="gallery-settings__row">
        <label htmlFor={fovId}>Field of view</label>
        <output htmlFor={fovId}>{preferences.fov}°</output>
      </div>
      <div className="gallery-settings__inline">
        <input
          id={fovId}
          type="range"
          min={FOV_RANGE.min}
          max={FOV_RANGE.max}
          step={FOV_RANGE.step}
          value={preferences.fov}
          aria-describedby={`${fovId}-help`}
          aria-valuetext={`${preferences.fov} degrees`}
          onChange={(e) => set({ fov: Number(e.target.value) })}
        />
        <button
          type="button"
          className="gallery-settings__button"
          disabled={preferences.fov === FOV_RANGE.default}
          onClick={() => set({ fov: FOV_RANGE.default })}
        >
          <RotateCcw size={16} aria-hidden="true" /> Reset
        </button>
      </div>
      <p id={`${fovId}-help`} className="gallery-settings__help">
        <strong>Wider</strong> (higher number) shows more of the room at once, as if you
        stepped back; edges can look stretched. <strong>Closer</strong> (lower number)
        makes paintings and objects look larger, as if you stepped forward.
        The default is {FOV_RANGE.default}°.
      </p>

      <label className="gallery-settings__check">
        <input
          type="checkbox"
          checked={stable}
          disabled={reducedMotion}
          onChange={(e) => set({ stableCamera: e.target.checked })}
        />
        <span>
          <strong>Stable camera</strong>
          <small>
            {reducedMotion
              ? "On, because your device asks for reduced motion: no sway, guided moves cut straight to each display, and lighting stays still."
              : "No sway; guided moves cut straight to each display; lighting stays still."}
          </small>
        </span>
      </label>
      <label className="gallery-settings__check">
        <input
          type="checkbox"
          checked={preferences.walkSway && !stable}
          disabled={stable}
          onChange={(e) => set({ walkSway: e.target.checked })}
        />
        <span>
          <strong>Walking sway</strong>
          <small>
            {stable
              ? "Off while the camera is stable."
              : "A gentle rise and fall while you walk. Never while standing still."}
          </small>
        </span>
      </label>
      <label className="gallery-settings__check">
        <input
          type="checkbox"
          checked={preferences.footsteps}
          onChange={(e) => {
            set({ footsteps: e.target.checked });
            // The visitor's click: lets footsteps sound on iOS.
            galleryAudio.unlock();
          }}
        />
        <span>
          <strong>Footsteps</strong>
          <small>Soft steps while you walk.</small>
        </span>
      </label>
    </Section>
  );
}

function listTitles(tracks: readonly MusicTrack[]) {
  const titles = tracks.map((track) => `“${track.title}”`);
  return titles.length > 1 ? `${titles.slice(0, -1).join(", ")} and ${titles.at(-1)}` : titles[0] ?? "";
}

/** The playlist's current track, its credit and licence, and its controls. */
function NowPlaying({ tracks }: { tracks: readonly MusicTrack[] }) {
  const { state, queue } = useMusicQueue();
  const preferences = useGalleryPreferences();
  const current = tracks.find((track) => track.id === state.current) ?? tracks[0];
  const playing = state.level !== "off";
  // Playing as far as the visitor is concerned: not paused or muted (the
  // music may still be silent for a moment, under a guide with its own music).
  const on = !state.paused && !preferences.musicMuted;
  const canSkip = queue.length > 1;
  return (
    <section className="gallery-now-playing" aria-label="Gallery playlist">
      <p className="gallery-now-playing__label">
        {playing ? "Now playing" : on ? "Up next" : "Paused"}
        {queue.length > 0 && ` · ${Math.max(1, queue.findIndex((entry) => entry.id === current.id) + 1)} of ${queue.length}`}
      </p>
      <p className="gallery-now-playing__title" aria-live="polite">
        <strong>{current.title}</strong>
      </p>
      <p className="gallery-now-playing__credit">
        {current.credit} Licence: {current.licence}
        {current.licenceUrl && (
          <>
            {" "}
            <a href={current.licenceUrl} target="_blank" rel="noopener noreferrer">
              Licence details
            </a>
          </>
        )}
      </p>
      <div className="gallery-now-playing__controls">
        <button
          type="button"
          aria-label="Previous track"
          disabled={!canSkip}
          onClick={() => galleryAudio.skip(-1)}
        >
          <SkipBack size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="gallery-now-playing__play"
          aria-label={on ? "Pause music" : "Play music"}
          disabled={!queue.length}
          onClick={() => {
            if (on) return galleryAudio.pause();
            if (preferences.musicMuted) preferenceStore.update({ musicMuted: false });
            galleryAudio.play();
          }}
        >
          {on ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
          <span>{on ? "Pause" : "Play"}</span>
        </button>
        <button
          type="button"
          aria-label="Next track"
          disabled={!canSkip}
          onClick={() => galleryAudio.skip(1)}
        >
          <SkipForward size={18} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

function OfflineSettings() {
  const preferences = useGalleryPreferences();
  const [includeNarration, setIncludeNarration] = useState(true);
  const [includeMusic, setIncludeMusic] = useState(true);
  // The chosen track, or every track of the playlist.
  const chosen = resolveMusic(preferences.musicTrack);
  const musicIds = includeMusic ? chosen.tracks.map((item) => item.id) : [];
  const offline = useOfflineGallery({ includeNarration, musicIds });
  const { state, status, plan, progress, error, persisted, online } = offline;
  const busy = state === "downloading";
  const saved = status.state === "available" ? status.pointer : null;
  const fraction = progress && progress.totalBytes ? Math.min(1, progress.doneBytes / progress.totalBytes) : 0;

  return (
    <Section id="offline" title="Offline access">
      <p className="gallery-settings__help">
        Save the gallery on this device to visit it without internet. A first visit always
        needs internet; there is no separately packaged offline version.
      </p>

      {state === "unsupported" && (
        <p className="gallery-settings__note" role="status">
          This browser can’t save the gallery for offline use (it needs service workers and
          site storage, which private windows often turn off).
        </p>
      )}
      {state === "unavailable" && (
        <p className="gallery-settings__note" role="status">
          {online
            ? "Offline download isn’t available on this version of the site."
            : "Connect to the internet to download the gallery."}
        </p>
      )}

      {saved && (
        <p className="gallery-settings__ok" role="status">
          <CheckCircle2 size={18} aria-hidden="true" />
          <span>
            <strong>Available offline.</strong> Saved {new Date(saved.savedAt).toLocaleDateString()},{" "}
            {mb(saved.bytes)}
            {saved.includes.narration ? ", with audio guides" : ", without audio guides"}
            {saved.includes.music.length ? " and music." : ", without music."}
            {status.state === "available" && status.updateAvailable && (
              <> An update is available; your saved copy keeps working until it finishes.</>
            )}
            {persisted === false && (
              <> Your browser may clear it if the device runs low on storage.</>
            )}
          </span>
        </p>
      )}
      {status.state === "damaged" && !busy && (
        <p className="gallery-settings__warn" role="status">
          Part of your saved copy was cleared by the browser ({status.missing} files), so it
          won’t work offline. Download it again, or remove it.
        </p>
      )}
      {status.state === "partial" && !busy && (
        <p className="gallery-settings__warn" role="status">
          A download didn’t finish ({status.savedFiles} files saved so far). It is not
          available offline yet.
        </p>
      )}

      {plan && state !== "unsupported" && (!saved || (status.state === "available" && status.updateAvailable)) && (
        <fieldset className="gallery-settings__group" disabled={busy}>
          <legend>Include</legend>
          <label className="gallery-settings__check">
            <input type="checkbox" checked disabled />
            <span>
              <strong>The gallery</strong>
              <small>
                Room and objects ({mb(plan.bytesByGroup.model)}), paintings, texts and site code (
                {mb(plan.bytesByGroup.app + plan.bytesByGroup.art)}). Required.
              </small>
            </span>
          </label>
          <label className="gallery-settings__check">
            <input
              type="checkbox"
              checked={includeNarration}
              onChange={(e) => setIncludeNarration(e.target.checked)}
            />
            <span>
              <strong>Audio guides</strong>
              <small>All 15 recordings{includeNarration ? ` (${mb(plan.bytesByGroup.narration)})` : ""}.</small>
            </span>
          </label>
          <label className="gallery-settings__check">
            <input
              type="checkbox"
              checked={includeMusic && chosen.kind !== "none"}
              disabled={chosen.kind === "none"}
              onChange={(e) => setIncludeMusic(e.target.checked)}
            />
            <span>
              <strong>Background music</strong>
              <small>
                {chosen.kind === "playlist"
                  ? `The gallery playlist: all ${chosen.tracks.length} tracks${includeMusic ? ` (${mb(plan.bytesByGroup.music)})` : ""}.`
                  : chosen.kind === "track"
                    ? `Your current track, “${chosen.tracks[0].title}”${includeMusic ? ` (${mb(plan.bytesByGroup.music)})` : ""}.`
                    : "No music selected in Sound."}
              </small>
            </span>
          </label>
        </fieldset>
      )}

      {busy && progress && (
        <div className="gallery-settings__progress">
          <span
            className="gallery-progress"
            role="progressbar"
            aria-label="Offline download progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(fraction * 100)}
            style={{ "--progress": fraction } as CSSProperties}
          >
            <span />
          </span>
          <p role="status">
            {progress.phase === "checking"
              ? "Checking what is already saved…"
              : progress.phase === "verifying"
                ? "Checking every saved file…"
                : `Saved ${mb(progress.doneBytes)} of ${mb(progress.totalBytes)} (${progress.doneFiles} of ${progress.totalFiles} files).`}
          </p>
        </div>
      )}
      {error && !busy && (
        <p className="gallery-settings__warn" role="alert">
          {error}
        </p>
      )}

      <div className="gallery-settings__actions">
        {busy ? (
          <button type="button" className="gallery-settings__button" onClick={offline.cancel}>
            <X size={16} aria-hidden="true" /> Stop download
          </button>
        ) : plan && (!saved || (status.state === "available" && status.updateAvailable)) ? (
          <button
            type="button"
            className="gallery-settings__button gallery-settings__button--primary"
            disabled={!online}
            onClick={() => void offline.download()}
          >
            <Download size={16} aria-hidden="true" />
            {saved
              ? `Update offline copy (${mb(plan.totalBytes)})`
              : state === "error" || status.state === "partial" || status.state === "damaged"
                ? `Retry download (${mb(plan.totalBytes)})`
                : `Download gallery for offline use (${mb(plan.totalBytes)})`}
          </button>
        ) : null}
        {(saved || status.state === "partial" || status.state === "damaged") && !busy && (
          <button type="button" className="gallery-settings__button" onClick={() => void offline.remove()}>
            <Trash2 size={16} aria-hidden="true" />
            {saved ? "Remove offline copy" : "Remove saved files"}
          </button>
        )}
      </div>
      {!online && !saved && plan && (
        <p className="gallery-settings__note">You’re offline. Connect to download.</p>
      )}
      <p className="gallery-settings__help">
        To use it offline: open this page in the same browser on this device, even with no
        connection. On iPhone and iPad, Safari may clear saved websites you haven’t opened
        for a few weeks; adding AZANIA to the Home Screen helps keep it.
      </p>
    </Section>
  );
}

/**
 * Settings: sound, view and walking, and offline access. A side panel on
 * larger screens and a sheet on phones; Close stays visible while the content
 * scrolls.
 */
export default function GallerySettings({
  section,
  reducedMotion,
  onClose,
}: {
  section: SettingsSection;
  reducedMotion: boolean;
  onClose: () => void;
}) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    document.getElementById(`settings-${section}`)?.scrollIntoView({ block: "start" });
    const handler = (event: KeyboardEvent) => {
      if (event.code !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [section, onClose]);
  return (
    <aside className="gallery-panel gallery-settings" aria-labelledby="gallery-settings-title">
      <div className="gallery-settings__head">
        <h1 id="gallery-settings-title">Settings</h1>
        <nav aria-label="Settings sections">
          <a href="#settings-sound">Sound</a>
          <a href="#settings-view">View</a>
          <a href="#settings-offline">Offline</a>
        </nav>
        <button ref={close} className="dialog-close" aria-label="Close settings" onClick={onClose}>
          <X size={22} />
        </button>
      </div>
      <div className="gallery-panel__body">
        <SoundSettings />
        <ViewSettings reducedMotion={reducedMotion} />
        <OfflineSettings />
      </div>
      <div className="gallery-panel__footer">
        <button className="pill-button gallery-panel__cta" onClick={onClose}>
          Done
        </button>
      </div>
    </aside>
  );
}
