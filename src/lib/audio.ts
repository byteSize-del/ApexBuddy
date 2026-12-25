"use client";

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** command.volume (0–100) × master volume (0–100) → HTMLAudioElement.volume (0–1). */
export function effectiveVolume(commandVolume: number, globalVolume: number): number {
  const c = Number.isFinite(commandVolume) ? commandVolume : 0;
  const g = Number.isFinite(globalVolume) ? globalVolume : 0;
  return clamp01((c / 100) * (g / 100));
}

/* ── Built-in test chime (synthesized WAV data URL — no asset downloads) ──── */

let cachedChimeUrl: string | null = null;

export function getChimeUrl(): string {
  if (!cachedChimeUrl) cachedChimeUrl = buildChimeDataUrl();
  return cachedChimeUrl;
}

function buildChimeDataUrl(): string {
  const sampleRate = 22050;
  const durationSec = 0.5;
  const frameCount = Math.floor(sampleRate * durationSec);
  const mix = new Float32Array(frameCount);

  const notes = [
    { freq: 880.0, start: 0.0, len: 0.18, gain: 0.5 },
    { freq: 1318.51, start: 0.13, len: 0.34, gain: 0.58 },
  ];

  for (const note of notes) {
    const start = Math.floor(note.start * sampleRate);
    const count = Math.floor(note.len * sampleRate);
    for (let i = 0; i < count && start + i < frameCount; i += 1) {
      const t = i / sampleRate;
      const attack = Math.min(1, t / 0.006);
      const decay = Math.exp(-t * 8.5);
      const wave =
        Math.sin(2 * Math.PI * note.freq * t) +
        0.18 * Math.sin(2 * Math.PI * note.freq * 2 * t) +
        0.07 * Math.sin(2 * Math.PI * note.freq * 3 * t);
      mix[start + i] += wave * attack * decay * note.gain * 0.5;
    }
  }

  const dataSize = frameCount * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(36, "data");
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < frameCount; i += 1) {
    const sample = Math.max(-1, Math.min(1, mix[i]));
    view.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x2000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

export function playChime(volume = 0.6): void {
  if (typeof window === "undefined") return;
  try {
    const audio = new Audio(getChimeUrl());
    audio.volume = clamp01(volume);
    void audio.play().catch(() => {
      /* autoplay blocked until first user gesture — harmless */
    });
  } catch {
    /* ignore */
  }
}

/* ── Dashboard local playback engine ──────────────────────────────────────── */

/**
 * Caches one HTMLAudioElement per command so sounds start instantly.
 * `play()` restarts the command's element; different commands can overlap.
 */
export class SoundBoardPlayer {
  private elements = new Map<string, HTMLAudioElement>();
  private urls = new Map<string, string>();
  private pendingRetry: (() => void) | null = null;
  private unlockHandler: (() => void) | null = null;

  preload(
    items: Array<{ id: string; audio_url: string }>,
    mode: "auto" | "metadata" | "none" = "auto",
  ): void {
    const alive = new Set(items.map((item) => item.id));
    for (const id of Array.from(this.elements.keys())) {
      if (!alive.has(id)) this.remove(id);
    }
    if (mode === "none") return;
    for (const item of items) {
      if (!item.audio_url) continue;
      const existing = this.elements.get(item.id);
      if (existing && this.urls.get(item.id) === item.audio_url) {
        if (mode === "auto" && existing.preload !== "auto") existing.preload = "auto";
        continue;
      }
      if (existing) this.detach(existing);
      const el = new Audio();
      el.preload = mode;
      el.src = item.audio_url;
      this.elements.set(item.id, el);
      this.urls.set(item.id, item.audio_url);
    }
  }

  /** Promotes one sound to eager buffering (e.g. on pad hover/focus) without downloading the whole deck. */
  preloadOne(id: string, url: string): void {
    if (typeof window === "undefined" || !url) return;
    const existing = this.elements.get(id);
    if (existing && this.urls.get(id) === url) {
      if (existing.preload !== "auto") existing.preload = "auto";
      return;
    }
    if (existing) this.detach(existing);
    const el = new Audio();
    el.preload = "auto";
    el.src = url;
    this.elements.set(id, el);
    this.urls.set(id, url);
  }

  remove(id: string): void {
    const el = this.elements.get(id);
    if (el) this.detach(el);
    this.elements.delete(id);
    this.urls.delete(id);
  }

  play(id: string, url: string, volume: number): void {
    if (typeof window === "undefined" || !url) return;
    let el = this.elements.get(id);
    if (!el || this.urls.get(id) !== url) {
      if (el) this.remove(id);
      el = new Audio();
      el.preload = "auto";
      el.src = url;
      this.elements.set(id, el);
      this.urls.set(id, url);
    }
    try {
      el.pause();
      el.currentTime = 0;
    } catch {
      /* not seekable yet */
    }
    el.volume = clamp01(volume);
    this.attempt(el);
  }

  stopAll(): void {
    this.pendingRetry = null;
    for (const el of this.elements.values()) {
      try {
        el.pause();
        el.currentTime = 0;
      } catch {
        /* ignore */
      }
    }
  }

  dispose(): void {
    this.stopAll();
    if (this.unlockHandler && typeof window !== "undefined") {
      window.removeEventListener("pointerdown", this.unlockHandler, true);
      this.unlockHandler = null;
    }
    for (const id of Array.from(this.elements.keys())) this.remove(id);
  }

  private detach(el: HTMLAudioElement): void {
    try {
      el.pause();
      el.removeAttribute("src");
      el.load();
    } catch {
      /* ignore */
    }
  }

  private attempt(el: HTMLAudioElement): void {
    try {
      const promise = el.play();
      if (promise && typeof promise.catch === "function") {
        promise.catch((error: unknown) => {
          const name = (error as { name?: string } | null)?.name;
          if (name === "NotAllowedError") {
            // Chat triggers fire without a user gesture. Retry the last blocked
            // sound on the next click so the dashboard preview starts working.
            this.armUnlock(() => this.attempt(el));
          } else if (name !== "AbortError") {
            console.warn("[ApexBuddy] Local audio playback failed:", error);
          }
        });
      }
    } catch (error) {
      console.warn("[ApexBuddy] Local audio playback failed:", error);
    }
  }

  private armUnlock(retry: () => void): void {
    this.pendingRetry = retry;
    if (this.unlockHandler || typeof window === "undefined") return;
    const handler = () => {
      const pending = this.pendingRetry;
      this.pendingRetry = null;
      window.removeEventListener("pointerdown", handler, true);
      this.unlockHandler = null;
      pending?.();
    };
    this.unlockHandler = handler;
    window.addEventListener("pointerdown", handler, { capture: true, passive: true });
  }
}
