"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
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
  const musicWasPlaying = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");

  const restoreMusic = () => {
    if (!musicWasPlaying.current) return;
    musicWasPlaying.current = false;
    void music.current?.play().catch(() => undefined);
  };

  useEffect(() => {
    const element = player.current;
    return () => {
      element?.pause();
      if (musicWasPlaying.current) {
        musicWasPlaying.current = false;
        void music.current?.play().catch(() => undefined);
      }
    };
  }, [music]);

  const play = async () => {
    const element = player.current;
    if (!element) return;
    const background = music.current;
    if (background && !background.paused) {
      musicWasPlaying.current = true;
      background.pause();
    }
    if (element.readyState < 2) setStatus("loading");
    try {
      await element.play();
    } catch {
      setStatus("error");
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
            if (player.current) player.current.currentTime = 0;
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
      <details className="exhibit-transcript">
        <summary>Read the transcript</summary>
        <p>{audio.transcript}</p>
        {audio.credit && <p className="exhibit-credit-line">{audio.credit}</p>}
      </details>
    </div>
  );
}
