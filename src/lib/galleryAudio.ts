/**
 * Background music and footsteps for the gallery (browser only). One music
 * element for the whole visit, whatever the visitor navigates to, so two
 * pieces of music can never overlap; the rules for its level are in
 * audioMix.ts.
 *
 * Music is a queue: one track on repeat, or the gallery playlist (each track
 * once, advancing when it ends, then from the start). Tracks load only when
 * they are about to play. A track that fails to load is skipped and not tried
 * again until the visitor changes the music or the connection comes back.
 *
 * Volume goes through a Web Audio gain node where available, because iOS
 * Safari ignores `HTMLMediaElement.volume`. Elsewhere, or if Web Audio fails,
 * the element's own volume is ramped instead.
 */
import {
  combineNarration,
  DUCK_DOWN_SECONDS,
  DUCK_UP_SECONDS,
  musicMix,
  stepQueue,
  type NarrationState,
} from "./audioMix";

export type QueueEntry = { id: string; url: string; gain: number };

type MusicSettings = {
  /** What to play, in order. Empty: no music. */
  queue: readonly QueueEntry[];
  /** "track": the one entry repeats. "playlist": advance when each ends. */
  mode: "track" | "playlist";
  volume: number;
  muted: boolean;
  background: "music" | "narration-only";
};

/** What the page shows about the music (Settings, data-music). */
export type MusicState = {
  /** "full", "ducked" (under speech) or "off": off unless actually playing. */
  level: "off" | "full" | "ducked";
  /** Id of the current track (whether or not it is playing), or null. */
  current: string | null;
  /** The visitor pressed Pause (until they press Play or change the music). */
  paused: boolean;
  /** URLs that failed to load this time. */
  failed: readonly string[];
};

type AudioContextClass = typeof AudioContext;

const OFF: MusicState = Object.freeze({ level: "off", current: null, paused: false, failed: [] });

class GalleryAudio {
  private element: HTMLAudioElement | null = null;
  private context: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private unlocked = false;
  private wanted = false;
  private settings: MusicSettings = {
    queue: [],
    mode: "track",
    volume: 0.6,
    muted: false,
    background: "music",
  };
  /** Position in the queue. */
  private index = 0;
  /** The visitor pressed Pause. */
  private userPaused = false;
  private narrations = new Map<symbol, NarrationState>();
  private stopTimer: number | null = null;
  private rampFrame: number | null = null;
  private listeners = new Set<() => void>();
  /** What the music is aiming for. */
  private level: MusicState["level"] = "off";
  private failedUrls = new Set<string>();
  private watchingConnection = false;
  private state: MusicState = OFF;

  getState = () => this.state;
  /** The music's level (shown as data-music on the gallery, which the browser tests read). */
  getLevel = () => this.state.level;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /**
   * Call from inside a click or key handler: browsers only allow audio to
   * start from a visitor's action (iOS needs the first play() right here).
   */
  unlock() {
    this.unlocked = true;
    this.ensureContext();
    void this.context?.resume().catch(() => undefined);
    this.sync(true);
  }

  /** Whether the gallery currently wants music (exploring, touring, viewing). */
  setWanted(wanted: boolean) {
    if (this.wanted === wanted) return;
    this.wanted = wanted;
    this.sync();
  }

  configure(settings: Partial<MusicSettings>) {
    const before = this.settings;
    this.settings = { ...before, ...settings };
    const queue = this.settings.queue;
    const key = (s: MusicSettings) => `${s.mode}|${s.queue.map((entry) => entry.url).join("|")}`;
    if (key(before) !== key(this.settings)) {
      // The visitor chose other music, or which tracks can play changed
      // (offline): forget failures. Still the playlist, with fewer or more
      // tracks: keep the current track so playback carries on where it is.
      // Anything else starts from the top (the playlist from its first track).
      const stillPlaylist = before.mode === "playlist" && this.settings.mode === "playlist";
      const currentUrl = before.queue[this.index]?.url;
      const kept = stillPlaylist ? queue.findIndex((entry) => entry.url === currentUrl) : -1;
      this.index = kept >= 0 ? kept : 0;
      if (before.queue.length && kept < 0) this.userPaused = false;
      this.failedUrls.clear();
      if (this.element) this.element.loop = this.loops();
      if (kept < 0) this.load(false);
    }
    this.sync(true);
  }

  /** Play after the visitor's Pause (call from a click: it may start audio). */
  play() {
    this.userPaused = false;
    this.unlock();
  }

  /** The visitor's Pause: fades out and keeps the position. */
  pause() {
    this.userPaused = true;
    this.sync();
  }

  /** Next or previous track in the queue (call from a click). */
  skip(direction: 1 | -1) {
    const next = stepQueue(this.settings.queue.length, this.index, direction, (i) =>
      this.failedUrls.has(this.settings.queue[i].url),
    );
    if (next < 0) return;
    this.index = next;
    this.userPaused = false;
    this.load(true);
    this.unlock();
  }

  /** An audio guide started or stopped. Returns a function to call when it stops. */
  narration(state: NarrationState) {
    const token = Symbol("narration");
    this.narrations.set(token, state);
    this.sync();
    return () => {
      if (this.narrations.delete(token)) this.sync();
    };
  }

  /** Leaving the gallery: stop and release everything. */
  stop() {
    this.wanted = false;
    this.narrations.clear();
    this.clearTimers();
    if (this.element) {
      this.element.pause();
      this.element.removeAttribute("src");
      this.element.load();
    }
    this.element = null;
    this.level = "off";
    this.failedUrls.clear();
    this.gainNode?.disconnect();
    this.gainNode = null;
    void this.context?.close().catch(() => undefined);
    this.context = null;
    this.noise = null;
    this.unlocked = false;
    this.userPaused = false;
    this.index = 0;
    this.settings = { ...this.settings, queue: [] };
    this.emit();
  }

  /** A soft footstep (generated, no recording). `strength` 0–1. */
  footstep(strength = 1) {
    const context = this.context;
    if (!context || context.state !== "running") return;
    if (!this.noise) {
      const length = Math.floor(context.sampleRate * 0.14);
      this.noise = context.createBuffer(1, length, context.sampleRate);
      const data = this.noise.getChannelData(0);
      let last = 0;
      for (let i = 0; i < length; i++) {
        // Brown-ish noise: soft and low, like a shoe on a hard floor.
        last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.02;
        data[i] = last * 6;
      }
    }
    const source = context.createBufferSource();
    source.buffer = this.noise;
    source.playbackRate.value = 0.85 + Math.random() * 0.3;
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420 + Math.random() * 220;
    const envelope = context.createGain();
    const now = context.currentTime;
    const peak = 0.16 * Math.min(1, Math.max(0, strength));
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(peak, now + 0.008);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    source.connect(filter).connect(envelope).connect(context.destination);
    source.start(now);
    source.stop(now + 0.15);
  }

  private current(): QueueEntry | null {
    const entry = this.settings.queue[this.index];
    return entry && !this.failedUrls.has(entry.url) ? entry : null;
  }

  /** A single track repeats on the element itself; a playlist advances. */
  private loops() {
    return this.settings.mode === "track" || this.settings.queue.length === 1;
  }

  private emit() {
    const entry = this.settings.queue[this.index];
    const playing = Boolean(this.element && !this.element.paused);
    const next: MusicState = {
      level: playing ? this.level : "off",
      current: entry?.id ?? null,
      paused: this.userPaused,
      failed: [...this.failedUrls],
    };
    const same =
      next.level === this.state.level &&
      next.current === this.state.current &&
      next.paused === this.state.paused &&
      next.failed.join("|") === this.state.failed.join("|");
    if (!same) this.state = next;
    this.listeners.forEach((listener) => listener());
  }

  /**
   * Points the element at the current entry. With `resume`, it plays from the
   * start of that track if music should be playing.
   */
  private load(resume: boolean) {
    const element = this.element;
    const entry = this.current();
    if (!element) {
      this.emit();
      return;
    }
    const wasPlaying = !element.paused;
    element.pause();
    if (entry) {
      element.src = entry.url;
      element.loop = this.loops();
      element.load();
    } else element.removeAttribute("src");
    if (wasPlaying || resume) this.applyGain(0, 0);
    this.sync(resume || wasPlaying);
  }

  /** The current track ended (playlist mode): on to the next. */
  private ended() {
    if (this.loops()) return;
    const next = stepQueue(this.settings.queue.length, this.index, 1, (i) =>
      this.failedUrls.has(this.settings.queue[i].url),
    );
    if (next < 0) return;
    this.index = next;
    this.load(true);
  }

  /**
   * A track couldn't be loaded: remember it and, if it is the current one,
   * skip to the next. `url` is the track the failure belongs to: a failure
   * can be reported after the player has already moved on, and must not be
   * blamed on the track playing by then.
   */
  private failed(url: string) {
    if (this.failedUrls.has(url)) return;
    this.failedUrls.add(url);
    const entry = this.settings.queue[this.index];
    if (!entry || entry.url !== url) {
      this.emit();
      return;
    }
    this.clearTimers();
    this.element?.pause();
    this.level = "off";
    const next = stepQueue(this.settings.queue.length, this.index, 1, (i) =>
      this.failedUrls.has(this.settings.queue[i].url),
    );
    if (next >= 0 && next !== this.index) {
      this.index = next;
      this.load(true);
      return;
    }
    this.emit();
  }

  private ensureContext() {
    if (this.context || typeof window === "undefined") return;
    const Context: AudioContextClass | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: AudioContextClass }).webkitAudioContext;
    if (!Context) return;
    try {
      this.context = new Context();
    } catch {
      this.context = null;
    }
  }

  private ensureElement() {
    const entry = this.current();
    if (this.element || typeof Audio === "undefined" || !entry) return this.element;
    const element = new Audio();
    element.loop = this.loops();
    // Load on demand: nothing is fetched until the track is about to play.
    element.preload = "none";
    element.src = entry.url;
    element.addEventListener("play", () => this.emit());
    element.addEventListener("pause", () => this.emit());
    element.addEventListener("ended", () => this.ended());
    element.addEventListener("error", () => {
      const entry = this.settings.queue[this.index];
      if (entry && element.error && element.src.endsWith(entry.url)) this.failed(entry.url);
    });
    if (!this.watchingConnection) {
      this.watchingConnection = true;
      window.addEventListener("online", () => {
        if (!this.failedUrls.size) return;
        this.failedUrls.clear();
        this.emit();
        this.sync();
      });
    }
    this.element = element;
    if (this.context) {
      try {
        const source = this.context.createMediaElementSource(element);
        this.gainNode = this.context.createGain();
        this.gainNode.gain.value = 0;
        source.connect(this.gainNode).connect(this.context.destination);
      } catch {
        this.gainNode = null;
      }
    }
    if (!this.gainNode) element.volume = 0;
    return element;
  }

  private currentGain() {
    if (this.gainNode) return this.gainNode.gain.value;
    return this.element?.volume ?? 0;
  }

  private applyGain(target: number, seconds: number) {
    if (this.rampFrame !== null) cancelAnimationFrame(this.rampFrame);
    this.rampFrame = null;
    if (this.gainNode && this.context) {
      const param = this.gainNode.gain;
      const now = this.context.currentTime;
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      if (seconds > 0) param.linearRampToValueAtTime(target, now + seconds);
      else param.setValueAtTime(target, now);
      return;
    }
    const element = this.element;
    if (!element) return;
    const from = element.volume;
    if (seconds <= 0) {
      element.volume = target;
      return;
    }
    const start = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - start) / (seconds * 1000));
      element.volume = from + (target - from) * t;
      this.rampFrame = t < 1 ? requestAnimationFrame(step) : null;
    };
    this.rampFrame = requestAnimationFrame(step);
  }

  private clearTimers() {
    if (this.stopTimer !== null) window.clearTimeout(this.stopTimer);
    this.stopTimer = null;
    if (this.rampFrame !== null) cancelAnimationFrame(this.rampFrame);
    this.rampFrame = null;
  }

  /** Brings the element in line with the rules. `immediate`: inside a gesture. */
  private sync(immediate = false) {
    if (typeof window === "undefined") return;
    const narration = combineNarration(this.narrations.values());
    const entry = this.current();
    const { gain, play } = musicMix({
      unlocked: this.unlocked,
      wanted: this.wanted,
      hasTrack: Boolean(entry) && !this.userPaused,
      volume: this.settings.volume,
      muted: this.settings.muted,
      trackGain: entry?.gain ?? 1,
      narration,
      background: this.settings.background,
    });
    const level = !play ? "off" : narration === "none" ? "full" : "ducked";
    if (level !== this.level) this.level = level;
    if (play && entry) {
      const element = this.ensureElement();
      if (!element) return;
      if (this.stopTimer !== null) {
        window.clearTimeout(this.stopTimer);
        this.stopTimer = null;
      }
      if (!element.src.endsWith(entry.url)) {
        element.src = entry.url;
        element.loop = this.loops();
        element.load();
      }
      const goingDown = gain < this.currentGain();
      if (element.paused) {
        this.applyGain(0, 0);
        const url = entry.url;
        void element.play().catch((error: unknown) => {
          // Blocked until the visitor interacts: stay silent and wait. A file
          // that can't be loaded (offline without the music downloaded) is
          // remembered and skipped, so it isn't tried again and again.
          if (error instanceof DOMException && error.name === "NotSupportedError") this.failed(url);
        });
      }
      this.applyGain(gain, goingDown ? DUCK_DOWN_SECONDS : immediate ? 0.6 : DUCK_UP_SECONDS);
      this.emit();
      return;
    }
    this.emit();
    const element = this.element;
    if (!element || element.paused || this.stopTimer !== null) return;
    this.applyGain(0, DUCK_DOWN_SECONDS);
    // Paused, not stopped: the track resumes from the same position.
    this.stopTimer = window.setTimeout(() => {
      this.stopTimer = null;
      element.pause();
    }, DUCK_DOWN_SECONDS * 1000 + 50);
  }
}

/** The one mixer for the page. */
export const galleryAudio = new GalleryAudio();
