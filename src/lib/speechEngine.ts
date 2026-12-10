/**
 * Dual-Engine Speech Controller:
 *  1) Gemini 2.5 Flash TTS (Ultra-human neural voices: Orus, Charon, Puck, Fenrir, Kore, Aoede, Zephyr, Leda)
 *     with automatic next-chunk prefetching, WAV caching, and instant "Professor" barge-in.
 *  2) Humanized Browser SpeechSynthesis automatic fallback.
 * Plus Simultaneous "Professor" Wake-Word Engine & Screen Wake Lock API.
 */

import type { VoiceEngineMode } from "@/types/qap";
import { DEFAULT_GEMINI_VOICE } from "@/lib/geminiVoices";

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: {
        transcript: string;
      };
    };
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
}

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

export interface WakeWordSessionCallbacks {
  onListeningChange?: (active: boolean) => void;
  onWakeWordDetected: () => void;
  onInterimQuestion?: (questionSoFar: string) => void;
  onQuestionCaptured: (question: string) => void;
  onResumeCommand?: () => void;
  onError?: (message: string) => void;
  isAwaitingResume?: () => boolean;
}

export interface SpeakOptions {
  rate?: number;
  voiceUri?: string;
  voiceEngine?: VoiceEngineMode;
  geminiVoiceName?: string;
  apiKey?: string;
  startChunk?: number;
  onChunkChange?: (index: number, total: number) => void;
  onFallbackToBrowser?: (reason: string) => void;
  onEnd?: () => void;
  onError?: (err: string) => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return Boolean(getSpeechRecognitionCtor());
}

function scorePortugueseVoice(v: SpeechSynthesisVoice): number {
  const name = v.name.toLowerCase();
  const lang = v.lang.toLowerCase();
  let score = 0;

  if (lang === "pt-br" || lang === "pt_br") score += 50;
  else if (lang.startsWith("pt")) score += 20;

  if (name.includes("natural")) score += 45;
  if (name.includes("neural")) score += 45;
  if (name.includes("online")) score += 30;
  if (name.includes("enhanced") || name.includes("premium")) score += 35;
  if (name.includes("google") && lang.startsWith("pt")) score += 38;

  if (name.includes("francisca")) score += 28;
  if (name.includes("antonio") || name.includes("antônio")) score += 26;
  if (name.includes("thalita")) score += 25;
  if (name.includes("luciana") || name.includes("felipe")) score += 22;

  if (name.includes("maria") && !name.includes("online")) score -= 8;
  if (name.includes("daniel") && !name.includes("online")) score -= 8;

  return score;
}

export function getBrazilianVoices(): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  const voices = window.speechSynthesis.getVoices();
  const ptVoices = voices.filter((v) => v.lang.toLowerCase().startsWith("pt"));
  const list = ptVoices.length > 0 ? ptVoices : voices;
  return [...list].sort((a, b) => scorePortugueseVoice(b) - scorePortugueseVoice(a));
}

export function pickBestPortugueseVoice(preferredUri?: string): SpeechSynthesisVoice | null {
  const voices = getBrazilianVoices();
  if (voices.length === 0) return null;
  if (preferredUri) {
    const exact = voices.find((v) => v.voiceURI === preferredUri);
    if (exact) return exact;
  }
  return voices[0];
}

export function humanizeTextForSpeech(text: string): string {
  return (
    text
      .replace(/\[([^\]]+)\]/g, "$1")
      .replace(/[*#_`~•▸]/g, " ")
      .replace(/\bArts?\.\s*/gi, "Artigo ")
      .replace(/§§\s*/g, "parágrafos ")
      .replace(/§\s*(\d+)[º°]?/g, "parágrafo $1 ")
      .replace(/§\s*único/gi, "parágrafo único")
      .replace(/\bCF\/88\b/gi, "Constituição Federal de 88")
      .replace(/\bCRFB\b/gi, "Constituição Federal")
      .replace(/\bObs\.?:?/gi, "Observação:")
      .replace(/\bEx\.?:?/gi, "Por exemplo:")
      .replace(/\bmáx\./gi, "máximo")
      .replace(/\bmín\./gi, "mínimo")
      .replace(/\bPE\b/g, "Pernambuco")
      .replace(/\bDF\b/g, "Distrito Federal")
      .replace(/\s*(?:->|=>|→)\s*/g, ", ou seja, ")
      .replace(/\s*\|\s*/g, ". ")
      .replace(/\s*\/\s*/g, " ou ")
      // Anti-echo safeguard so speaker output doesn't self-trigger "Professor"
      .replace(/\bprofessora?\b/gi, "instrutor")
      .replace(/\.{2,}/g, ".")
      .replace(/\s+([.,!?;:])/g, "$1")
      .replace(/\s+/g, " ")
      .trim()
  );
}

function splitNaturalChunks(text: string, maxChunkChars: number): string[] {
  const cleaned = humanizeTextForSpeech(text);
  if (!cleaned) return [];

  const sentences = cleaned.split(/(?<=[.!?])\s+/);
  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    const s = sentence.trim();
    if (!s) continue;

    if ((current + " " + s).trim().length <= maxChunkChars) {
      current = (current + " " + s).trim();
    } else {
      if (current) chunks.push(current);
      if (s.length <= maxChunkChars + 20) {
        current = s;
      } else {
        const clauses = s.split(/(?<=[,;:])\s+/);
        let buf = "";
        for (const clause of clauses) {
          if ((buf + " " + clause).trim().length <= maxChunkChars) {
            buf = (buf + " " + clause).trim();
          } else {
            if (buf) chunks.push(buf);
            buf = clause;
          }
        }
        current = buf;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

const WAKE_WORD_REGEX = /\b(?:ei\s+|o\s+|ô\s+|oi\s+|fala\s+|licen[cç]a\s+)?professora?\b[,.:;!?]*/i;
const RESUME_COMMAND_REGEX =
  /\b(pode\s+continuar|continua|continuar|retoma|retomar|pode\s+seguir|segue\s+a\s+aula|sim\s+pode|positivo|qap|beleza\s+pode)\b/i;

class TacticalSpeechController {
  private queue: string[] = [];
  private activeSessionId = 0;
  private isPausedFlag = false;
  private currentChunkIndex = 0;
  private activeRate = 1.0;
  private activeVoiceUri = "";
  private activeEngine: VoiceEngineMode = "gemini";
  private activeGeminiVoice = DEFAULT_GEMINI_VOICE;
  private activeApiKey = "";

  private pauseTimer: number | null = null;
  private activeAudio: HTMLAudioElement | null = null;
  private activeAbort: AbortController | null = null;
  private audioCache = new Map<string, string>();
  private inFlightCache = new Map<string, Promise<string | null>>();

  private onChunkChangeCb?: (index: number, total: number) => void;
  private onFallbackCb?: (reason: string) => void;
  private onFinishCb?: () => void;
  private onErrorCb?: (err: string) => void;

  // One-shot PTT recognizer
  private recognition: SpeechRecognitionLike | null = null;

  // Simultaneous "Professor" wake-word recognizer
  private wakeRec: SpeechRecognitionLike | null = null;
  private wakeActive = false;
  private wakeCapturing = false;
  private wakeCapturedText = "";
  private wakeSilenceTimer: number | null = null;
  private wakeRestartTimer: number | null = null;
  private wakeCallbacks: WakeWordSessionCallbacks | null = null;

  // Wake Lock
  private wakeLock: WakeLockSentinelLike | null = null;

  public async requestWakeLock(): Promise<boolean> {
    if (typeof navigator === "undefined") return false;
    try {
      const nav = navigator as unknown as {
        wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
      };
      if (!nav.wakeLock) return false;
      if (this.wakeLock && !this.wakeLock.released) return true;
      this.wakeLock = await nav.wakeLock.request("screen");
      return true;
    } catch {
      return false;
    }
  }

  public async releaseWakeLock(): Promise<void> {
    try {
      if (this.wakeLock && !this.wakeLock.released) {
        await this.wakeLock.release();
      }
    } catch {
      // Safe fallback
    } finally {
      this.wakeLock = null;
    }
  }

  private stopActiveAudioElement() {
    if (this.activeAbort) {
      try {
        this.activeAbort.abort();
      } catch {
        // ignore
      }
      this.activeAbort = null;
    }
    if (this.activeAudio) {
      try {
        this.activeAudio.onended = null;
        this.activeAudio.onerror = null;
        this.activeAudio.pause();
        this.activeAudio.currentTime = 0;
      } catch {
        // ignore
      }
      this.activeAudio = null;
    }
  }

  public cancelSpeech() {
    this.activeSessionId += 1;
    this.queue = [];
    this.isPausedFlag = false;
    this.currentChunkIndex = 0;
    if (this.pauseTimer !== null && typeof window !== "undefined") {
      window.clearTimeout(this.pauseTimer);
      this.pauseTimer = null;
    }
    this.stopActiveAudioElement();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore Safari edge errors
      }
    }
  }

  public pauseSpeech() {
    if (typeof window === "undefined") return;
    this.isPausedFlag = true;
    if (this.pauseTimer !== null) {
      window.clearTimeout(this.pauseTimer);
      this.pauseTimer = null;
    }
    if (this.activeAudio && !this.activeAudio.paused) {
      try {
        this.activeAudio.pause();
      } catch {
        // ignore
      }
      return;
    }
    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.pause();
      } catch {
        window.speechSynthesis.cancel();
      }
    }
  }

  public resumeSpeech() {
    if (typeof window === "undefined" || !this.isPausedFlag) return;
    this.isPausedFlag = false;

    if (this.activeAudio) {
      this.activeAudio.play().catch(() => {
        if (this.queue.length > 0 && this.currentChunkIndex < this.queue.length) {
          this.playCurrentChunk(this.activeSessionId);
        }
      });
      return;
    }

    if ("speechSynthesis" in window) {
      try {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
          return;
        }
      } catch {
        // fall through
      }
    }

    if (this.queue.length > 0 && this.currentChunkIndex < this.queue.length) {
      this.playCurrentChunk(this.activeSessionId);
    }
  }

  public speak(text: string, options?: SpeakOptions) {
    if (typeof window === "undefined") {
      options?.onEnd?.();
      return;
    }

    this.cancelSpeech();

    const engine: VoiceEngineMode = options?.voiceEngine ?? "gemini";
    const chunkLimit = engine === "gemini" ? 460 : 260;
    const chunks = splitNaturalChunks(text, chunkLimit);
    if (chunks.length === 0) {
      options?.onEnd?.();
      return;
    }

    this.activeSessionId += 1;
    const sessionId = this.activeSessionId;
    this.queue = chunks;
    this.currentChunkIndex = Math.min(options?.startChunk ?? 0, chunks.length - 1);
    this.activeRate = options?.rate ?? 1.0;
    this.activeVoiceUri = options?.voiceUri ?? "";
    this.activeEngine = engine;
    this.activeGeminiVoice = options?.geminiVoiceName || DEFAULT_GEMINI_VOICE;
    this.activeApiKey = options?.apiKey || "";
    this.onChunkChangeCb = options?.onChunkChange;
    this.onFallbackCb = options?.onFallbackToBrowser;
    this.onFinishCb = options?.onEnd;
    this.onErrorCb = options?.onError;
    this.isPausedFlag = false;

    this.playCurrentChunk(sessionId);
  }

  public getProgress(): { currentChunk: number; totalChunks: number } {
    return {
      currentChunk: this.currentChunkIndex,
      totalChunks: this.queue.length,
    };
  }

  private async fetchGeminiAudioUrl(
    chunkText: string,
    voiceName: string,
    apiKey: string,
    signal?: AbortSignal
  ): Promise<string | null> {
    const cacheKey = `${voiceName}::${chunkText}`;
    const cached = this.audioCache.get(cacheKey);
    if (cached) return cached;

    const existingFlight = this.inFlightCache.get(cacheKey);
    if (existingFlight) return existingFlight;

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (apiKey.trim()) {
      headers["x-gemini-api-key"] = apiKey.trim();
    }

    const promise = (async () => {
      try {
        const res = await fetch("/api/gemini/tts", {
          method: "POST",
          headers,
          signal,
          body: JSON.stringify({
            text: chunkText,
            voiceName,
          }),
        });

        if (!res.ok) {
          return null;
        }

        const blob = await res.blob();
        if (!blob || blob.size < 100) return null;

        const url = URL.createObjectURL(blob);
        // Bound cache to 28 chunks to keep memory light on mobile
        if (this.audioCache.size >= 28) {
          const oldestKey = this.audioCache.keys().next().value;
          if (oldestKey) {
            const oldestUrl = this.audioCache.get(oldestKey);
            if (oldestUrl) URL.revokeObjectURL(oldestUrl);
            this.audioCache.delete(oldestKey);
          }
        }
        this.audioCache.set(cacheKey, url);
        return url;
      } catch {
        return null;
      } finally {
        this.inFlightCache.delete(cacheKey);
      }
    })();

    this.inFlightCache.set(cacheKey, promise);
    return promise;
  }

  private playCurrentChunk(sessionId: number) {
    if (sessionId !== this.activeSessionId || this.isPausedFlag) return;
    if (this.currentChunkIndex >= this.queue.length) {
      this.onFinishCb?.();
      return;
    }

    if (this.activeEngine === "gemini") {
      this.playGeminiChunk(sessionId);
    } else {
      this.playBrowserChunk(sessionId);
    }
  }

  private async playGeminiChunk(sessionId: number) {
    const chunkText = this.queue[this.currentChunkIndex];
    this.onChunkChangeCb?.(this.currentChunkIndex, this.queue.length);

    const abort = new AbortController();
    this.activeAbort = abort;

    const audioUrl = await this.fetchGeminiAudioUrl(
      chunkText,
      this.activeGeminiVoice,
      this.activeApiKey,
      abort.signal
    );

    if (sessionId !== this.activeSessionId || this.isPausedFlag) return;

    if (!audioUrl) {
      // Smooth automatic fallback to humanized browser TTS
      this.activeEngine = "browser";
      this.onFallbackCb?.(
        "Usando voz natural do navegador (configure sua chave Gemini nas Configurações para ativar as vozes de estúdio do Gemini)."
      );
      this.playBrowserChunk(sessionId);
      return;
    }

    // Prefetch next chunk silently in background while this chunk plays!
    const nextChunk = this.queue[this.currentChunkIndex + 1];
    if (nextChunk) {
      this.fetchGeminiAudioUrl(nextChunk, this.activeGeminiVoice, this.activeApiKey).catch(() => {});
    }

    const audio = new Audio(audioUrl);
    audio.playbackRate = Math.min(1.5, Math.max(0.75, this.activeRate));
    this.activeAudio = audio;

    audio.onended = () => {
      if (sessionId !== this.activeSessionId || this.isPausedFlag) return;
      this.activeAudio = null;
      this.currentChunkIndex += 1;
      this.pauseTimer = window.setTimeout(() => {
        this.pauseTimer = null;
        this.playCurrentChunk(sessionId);
      }, 90);
    };

    audio.onerror = () => {
      if (sessionId !== this.activeSessionId) return;
      this.activeAudio = null;
      this.activeEngine = "browser";
      this.playBrowserChunk(sessionId);
    };

    try {
      await audio.play();
    } catch {
      if (sessionId !== this.activeSessionId) return;
      this.activeAudio = null;
      this.onErrorCb?.("Toque na tela para liberar a reprodução de áudio no navegador.");
    }
  }

  private playBrowserChunk(sessionId: number) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      this.onFinishCb?.();
      return;
    }
    if (sessionId !== this.activeSessionId || this.isPausedFlag) return;
    if (this.currentChunkIndex >= this.queue.length) {
      this.onFinishCb?.();
      return;
    }

    const utterance = new SpeechSynthesisUtterance(this.queue[this.currentChunkIndex]);
    utterance.lang = "pt-BR";
    utterance.rate = this.activeRate;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    const chosen = pickBestPortugueseVoice(this.activeVoiceUri);
    if (chosen) {
      utterance.voice = chosen;
    }

    this.onChunkChangeCb?.(this.currentChunkIndex, this.queue.length);

    utterance.onend = () => {
      if (sessionId !== this.activeSessionId || this.isPausedFlag) return;
      this.currentChunkIndex += 1;
      this.pauseTimer = window.setTimeout(() => {
        this.pauseTimer = null;
        this.playCurrentChunk(sessionId);
      }, 115);
    };

    utterance.onerror = (event) => {
      if (sessionId !== this.activeSessionId) return;
      if (event.error === "canceled" || event.error === "interrupted") return;
      this.onErrorCb?.(event.error || "Erro na síntese de voz");
    };

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      this.onErrorCb?.("Navegador bloqueou o áudio. Toque na tela e tente novamente.");
    }
  }

  /**
   * Simultaneous continuous listening for wake word "Professor".
   * Cuts off Gemini audio OR browser TTS in <5ms the moment "Professor" is heard.
   */
  public startWakeWordSession(callbacks: WakeWordSessionCallbacks): boolean {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      callbacks.onError?.(
        "Escuta contínua 'Professor' indisponível neste navegador. Use o botão Falar ou o campo de texto."
      );
      return false;
    }

    this.stopListening();
    this.stopWakeWordSession();

    this.wakeActive = true;
    this.wakeCapturing = false;
    this.wakeCapturedText = "";
    this.wakeCallbacks = callbacks;

    this.spawnWakeRecognizer();
    return true;
  }

  private clearWakeTimers() {
    if (this.wakeSilenceTimer !== null && typeof window !== "undefined") {
      window.clearTimeout(this.wakeSilenceTimer);
      this.wakeSilenceTimer = null;
    }
    if (this.wakeRestartTimer !== null && typeof window !== "undefined") {
      window.clearTimeout(this.wakeRestartTimer);
      this.wakeRestartTimer = null;
    }
  }

  private finalizeWakeQuestion() {
    if (!this.wakeCapturing) return;
    const question = this.wakeCapturedText.trim();
    this.wakeCapturing = false;
    this.wakeCapturedText = "";
    this.clearWakeTimers();

    if (question.length >= 2) {
      try {
        this.wakeRec?.abort();
      } catch {
        // ignore
      }
      this.wakeCallbacks?.onQuestionCaptured(question);
    } else {
      this.wakeCallbacks?.onInterimQuestion?.("");
    }
  }

  private scheduleWakeSilenceFinalize(delayMs: number) {
    if (this.wakeSilenceTimer !== null && typeof window !== "undefined") {
      window.clearTimeout(this.wakeSilenceTimer);
    }
    this.wakeSilenceTimer = window.setTimeout(() => {
      this.finalizeWakeQuestion();
    }, delayMs);
  }

  private spawnWakeRecognizer() {
    if (!this.wakeActive) return;
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    const rec = new Ctor();
    rec.lang = "pt-BR";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    let wakeResultOffset = -1;

    rec.onstart = () => {
      this.wakeCallbacks?.onListeningChange?.(true);
    };

    rec.onresult = (event) => {
      if (!this.wakeActive) return;

      let combinedRecent = "";
      for (let i = Math.max(0, event.resultIndex); i < event.results.length; i++) {
        const part = event.results[i][0]?.transcript || "";
        combinedRecent += (combinedRecent ? " " : "") + part;
      }
      const trimmedRecent = combinedRecent.trim();
      if (!trimmedRecent) return;

      if (
        !this.wakeCapturing &&
        this.wakeCallbacks?.isAwaitingResume?.() &&
        RESUME_COMMAND_REGEX.test(trimmedRecent)
      ) {
        try {
          rec.abort();
        } catch {
          // ignore
        }
        this.wakeCallbacks?.onResumeCommand?.();
        return;
      }

      if (!this.wakeCapturing) {
        const match = trimmedRecent.match(WAKE_WORD_REGEX);
        if (match && match.index !== undefined) {
          this.wakeCapturing = true;
          wakeResultOffset = event.resultIndex;
          const afterWake = trimmedRecent.slice(match.index + match[0].length).trim();
          this.wakeCapturedText = afterWake;

          // IMMEDIATELY stop Gemini audio or Browser TTS
          this.cancelSpeech();
          this.wakeCallbacks?.onWakeWordDetected();
          this.wakeCallbacks?.onInterimQuestion?.(afterWake);

          this.scheduleWakeSilenceFinalize(afterWake.length >= 4 ? 1750 : 6000);
        }
        return;
      }

      let fullFromWake = "";
      for (let i = Math.max(0, wakeResultOffset); i < event.results.length; i++) {
        const part = event.results[i][0]?.transcript || "";
        fullFromWake += (fullFromWake ? " " : "") + part;
      }
      const matchInFull = fullFromWake.match(WAKE_WORD_REGEX);
      const cleanQuestion =
        matchInFull && matchInFull.index !== undefined
          ? fullFromWake.slice(matchInFull.index + matchInFull[0].length).trim()
          : fullFromWake.trim();

      this.wakeCapturedText = cleanQuestion;
      this.wakeCallbacks?.onInterimQuestion?.(cleanQuestion);

      const lastRes = event.results[event.results.length - 1];
      const waitMs = cleanQuestion.length >= 4 ? (lastRes?.isFinal ? 1350 : 1850) : 5000;
      this.scheduleWakeSilenceFinalize(waitMs);
    };

    rec.onerror = (event) => {
      if (!this.wakeActive) return;
      if (event.error === "aborted" || event.error === "no-speech") return;
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        this.wakeActive = false;
        this.wakeCallbacks?.onListeningChange?.(false);
        this.wakeCallbacks?.onError?.(
          "Permissão de microfone negada. Autorize o microfone no navegador para dizer 'Professor'."
        );
      }
    };

    rec.onend = () => {
      if (this.wakeCapturing && this.wakeCapturedText.trim().length >= 3) {
        this.finalizeWakeQuestion();
      }
      if (this.wakeActive) {
        this.wakeRestartTimer = window.setTimeout(() => {
          this.spawnWakeRecognizer();
        }, 280);
      } else {
        this.wakeCallbacks?.onListeningChange?.(false);
      }
    };

    this.wakeRec = rec;
    try {
      rec.start();
    } catch {
      this.wakeRestartTimer = window.setTimeout(() => {
        if (this.wakeActive) this.spawnWakeRecognizer();
      }, 600);
    }
  }

  public stopWakeWordSession() {
    this.wakeActive = false;
    this.wakeCapturing = false;
    this.wakeCapturedText = "";
    this.clearWakeTimers();
    if (this.wakeRec) {
      try {
        this.wakeRec.onend = null;
        this.wakeRec.abort();
      } catch {
        // ignore
      }
      this.wakeRec = null;
    }
    this.wakeCallbacks?.onListeningChange?.(false);
    this.wakeCallbacks = null;
  }

  public isWakeWordActive(): boolean {
    return this.wakeActive;
  }

  public startListening(callbacks: {
    onStart?: () => void;
    onInterim?: (text: string) => void;
    onFinal: (text: string) => void;
    onError?: (reason: string) => void;
    onEnd?: () => void;
  }): boolean {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      callbacks.onError?.(
        "Microfone não suportado neste navegador. Use o campo de texto abaixo."
      );
      return false;
    }

    this.stopListening();

    const rec = new Ctor();
    rec.lang = "pt-BR";
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    let finalTranscript = "";
    let delivered = false;

    rec.onstart = () => {
      callbacks.onStart?.();
    };

    rec.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const part = res[0]?.transcript || "";
        if (res.isFinal) {
          finalTranscript += (finalTranscript ? " " : "") + part.trim();
        } else {
          interim += part;
        }
      }
      if (interim || finalTranscript) {
        callbacks.onInterim?.((finalTranscript + " " + interim).trim());
      }
    };

    rec.onerror = (event) => {
      if (event.error === "aborted") return;
      const friendly =
        event.error === "not-allowed"
          ? "Permissão de microfone negada. Autorize no navegador ou digite sua pergunta."
          : event.error === "no-speech"
          ? "Não ouvi nenhuma fala. Tente falar mais perto do microfone ou digite."
          : `Microfone indisponível (${event.error}). Use o campo de texto.`;
      callbacks.onError?.(friendly);
    };

    rec.onend = () => {
      if (!delivered && finalTranscript.trim()) {
        delivered = true;
        callbacks.onFinal(finalTranscript.trim());
      }
      callbacks.onEnd?.();
    };

    this.recognition = rec;
    try {
      rec.start();
      return true;
    } catch {
      callbacks.onError?.("Não foi possível ligar o microfone. Use o campo de texto.");
      return false;
    }
  }

  public stopListening() {
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        try {
          this.recognition.abort();
        } catch {
          // ignore
        }
      }
      this.recognition = null;
    }
  }
}

export const speechEngine = new TacticalSpeechController();
