"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Headphones, Pause, Play, RotateCcw } from "lucide-react";
import type { ExhibitAudio } from "@/src/data/exhibits";
import { galleryAudio } from "@/lib/galleryAudio";
import { useGalleryPreferences } from "@/src/hooks/useGalleryPreferences";
import { resolveMusic } from "@/src/data/music";

function clock(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** Shown in place of the player when an exhibit has no recording. */
export function AudioComingSoon() {
  return (
    <div className="exhibit-audio exhibit-audio--soon">
      <Headphones size={22} aria-hidden="true" />
      <p>
        <strong>Audio guide coming soon.</strong> No recording yet.
      </p>
    </div>
  );
}

/**
 * The narration that is playing, if any. Only one may play at a time; starting
 * another pauses this one.
 */
let activeNarration: HTMLAudioElement | null = null;

/**
 * Narration for one exhibit. Nothing loads or plays until the visitor presses
 * Play. While it plays, the gallery mixer (src/lib/galleryAudio.ts) lowers the
 * background music to a quiet bed, or stops it for a recording that has its
 * own music, and restores it afterwards. Unmounting (closing the view or
 * changing exhibit) stops the narration.
 */
export default function AudioGuide({ audio }: { audio: ExhibitAudio }) {
  const player = useRef<HTMLAudioElement>(null);
  const release = useRef<(() => void) | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const preferences = useGalleryPreferences();
  const music = resolveMusic(preferences.musicTrack);
  const track = music.tracks[0];
  const backgroundNote = audio.musicBed
    ? "This recording has its own music, so the gallery music pauses while it plays and carries on from the same place afterwards."
    : music.kind === "none" || preferences.musicMuted
      ? "Narration only: gallery music is off."
      : preferences.narrationBackground === "narration-only"
        ? "Narration only: the gallery music pauses while it plays."
        : music.kind === "playlist"
          ? "The gallery playlist plays quietly underneath."
          : `“${track.title}” plays quietly underneath.`;

  const speechStopped = useCallback(() => {
    release.current?.();
    release.current = null;
  }, []);
  const speechStarted = useCallback(() => {
    if (release.current) return;
    release.current = galleryAudio.narration(
      audio.musicBed ? "speech-with-music-bed" : "speech",
    );
  }, [audio.musicBed]);

  useEffect(() => {
    const element = player.current;
    return () => {
      if (!element) return;
      // Only pause: React may run this cleanup and then re-mount the same
      // element (Strict Mode, preserved state), so the source must stay.
      element.pause();
      if (activeNarration === element) activeNarration = null;
      speechStopped();
    };
  }, [speechStopped]);

  const play = async () => {
    const element = player.current;
    if (!element) return;
    if (activeNarration && activeNarration !== element) activeNarration.pause();
    activeNarration = element;
    // Inside the visitor's click: lets the quiet music bed start on iOS too.
    galleryAudio.unlock();
    speechStarted();
    // After a failed load the element stays in its error state until reloaded.
    if (element.error) element.load();
    if (element.readyState < 3) setStatus("loading");
    try {
      await element.play();
    } catch (error) {
      // Pausing before playback started is not a failure.
      if (error instanceof DOMException && error.name === "AbortError") return;
      setStatus("error");
      setPlaying(false);
      speechStopped();
    }
  };

  return (
    <div className="exhibit-audio">
      <audio
        ref={player}
        src={audio.src}
        preload="none"
        onPlay={() => {
          setPlaying(true);
          speechStarted();
        }}
        onPlaying={() => setStatus("idle")}
        onWaiting={() => setStatus("loading")}
        onCanPlay={() => setStatus((current) => (current === "loading" ? "idle" : current))}
        onPause={() => {
          setPlaying(false);
          speechStopped();
        }}
        onEnded={() => {
          setPlaying(false);
          speechStopped();
        }}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onDurationChange={(e) => {
          const value = e.currentTarget.duration;
          if (Number.isFinite(value)) setDuration(value);
        }}
        onError={() => {
          setStatus("error");
          setPlaying(false);
          speechStopped();
        }}
      />
      <div className="exhibit-audio__row">
        <button
          type="button"
          className="exhibit-audio__play"
          aria-label={playing ? "Pause audio guide" : "Play audio guide"}
          onClick={() => (playing ? player.current?.pause() : void play())}
        >
          {playing ? <Pause size={20} /> : <Play size={20} />}
        </button>
        <div className="exhibit-audio__track">
          <span className="exhibit-audio__label">Audio guide</span>
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(time, duration || 0)}
            disabled={!duration}
            aria-label="Audio guide position"
            aria-valuetext={`${clock(time)} of ${clock(duration)}`}
            onChange={(e) => {
              if (player.current)
                player.current.currentTime = Number(e.target.value);
            }}
          />
          <span className="exhibit-audio__time">
            {clock(time)} / {duration ? clock(duration) : "–:––"}
          </span>
        </div>
        <button
          type="button"
          className="exhibit-audio__replay"
          aria-label="Replay from the beginning"
          onClick={() => {
            const element = player.current;
            if (element && element.readyState > 0) element.currentTime = 0;
            setTime(0);
            void play();
          }}
        >
          <RotateCcw size={18} />
        </button>
      </div>
      <p className="exhibit-audio__status" role="status">
        {status === "loading"
          ? "Loading audio…"
          : status === "error"
            ? "The audio guide couldn’t play. Please try again."
            : ""}
      </p>
      <p className="exhibit-audio__note">
        {backgroundNote} <span>Change this in Settings → Sound.</span>
      </p>
      {audio.transcript ? (
        <details className="exhibit-transcript">
          <summary>Read the transcript</summary>
          <p>{audio.transcript}</p>
          {audio.credit && <p className="exhibit-credit-line">{audio.credit}</p>}
        </details>
      ) : (
        <p className="exhibit-transcript exhibit-transcript--pending">
          Transcript coming soon.
          {audio.credit && <span className="exhibit-credit-line"> {audio.credit}</span>}
        </p>
      )}
    </div>
  );
}
