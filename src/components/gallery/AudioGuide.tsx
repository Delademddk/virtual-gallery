"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { Headphones, Pause, Play, RotateCcw } from "lucide-react";
import type { ExhibitAudio } from "@/src/data/exhibits";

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
/** Whether gallery music was playing when narration paused it. */
let musicWasPlaying = false;

/**
 * Call when the gallery itself pauses its music, so a narration that ends or
 * closes afterwards does not start the music again.
 */
export function forgetNarrationMusic() {
  musicWasPlaying = false;
}

/**
 * Narration for one exhibit. Nothing loads or plays until the visitor presses
 * Play. Gallery music pauses while the narration plays and resumes afterwards
 * if it was playing before. Unmounting (closing the view or changing exhibit)
 * stops the narration.
 */
export default function AudioGuide({
  audio,
  music,
}: {
  audio: ExhibitAudio;
  music: RefObject<HTMLAudioElement | null>;
}) {
  const player = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");

  const restoreMusic = useCallback(() => {
    if (!musicWasPlaying) return;
    // Another narration has taken over and keeps the music paused.
    if (activeNarration && activeNarration !== player.current && !activeNarration.paused) return;
    musicWasPlaying = false;
    void music.current?.play().catch(() => undefined);
  }, [music]);

  useEffect(() => {
    const element = player.current;
    return () => {
      if (!element) return;
      // Only pause: React may run this cleanup and then re-mount the same
      // element (Strict Mode, preserved state), so the source must stay.
      element.pause();
      if (activeNarration === element) activeNarration = null;
      restoreMusic();
    };
  }, [restoreMusic]);

  const play = async () => {
    const element = player.current;
    if (!element) return;
    if (activeNarration && activeNarration !== element) activeNarration.pause();
    activeNarration = element;
    const background = music.current;
    if (background && !background.paused) {
      musicWasPlaying = true;
      background.pause();
    }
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
      restoreMusic();
    }
  };

  return (
    <div className="exhibit-audio">
      <audio
        ref={player}
        src={audio.src}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPlaying={() => setStatus("idle")}
        onWaiting={() => setStatus("loading")}
        onCanPlay={() => setStatus((current) => (current === "loading" ? "idle" : current))}
        onPause={() => {
          setPlaying(false);
          restoreMusic();
        }}
        onEnded={() => {
          setPlaying(false);
          restoreMusic();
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
          restoreMusic();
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
