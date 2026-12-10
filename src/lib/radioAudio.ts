/**
 * Web Audio API Tactical Radio Sound Synthesizer
 * Compatible with Android Chrome & iOS Safari via first-gesture AudioContext unlock.
 */

class RadioAudioEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private unlocked = false;

  private getContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  public setEnabled(value: boolean) {
    this.enabled = value;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isUnlocked(): boolean {
    return this.unlocked;
  }

  /**
   * Must be called on the first user click/touch on mobile devices
   * to unlock both Web Audio API and Web Speech Synthesis.
   */
  public async unlock(): Promise<boolean> {
    if (typeof window === "undefined") return false;
    try {
      const ctx = this.getContext();
      if (ctx) {
        if (ctx.state === "suspended") {
          await ctx.resume();
        }
        // Play a silent 1-sample buffer to satisfy iOS Safari audio unlock
        const buffer = ctx.createBuffer(1, 1, 22050);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(0);
      }

      // Warm up SpeechSynthesis on mobile browsers
      if ("speechSynthesis" in window && !this.unlocked) {
        window.speechSynthesis.getVoices();
      }

      this.unlocked = true;
      return true;
    } catch {
      return false;
    }
  }

  private scheduleTone(
    freq: number,
    startOffset: number,
    duration: number,
    gainPeak = 0.14,
    type: OscillatorType = "sine"
  ) {
    if (!this.enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  /**
   * Short sharp tactical high-pitched beep when opening microphone (PTT TX)
   */
  public playPttOpen() {
    if (!this.enabled) return;
    this.scheduleTone(1680, 0, 0.075, 0.13, "triangle");
    this.scheduleTone(2150, 0.045, 0.055, 0.09, "sine");
  }

  /**
   * Classic Military "Roger Beep" (two short confirmation tones)
   * Played when ending student speech or instructor transmission
   */
  public playRogerBeep() {
    if (!this.enabled) return;
    this.scheduleTone(1420, 0, 0.07, 0.12, "sine");
    this.scheduleTone(1080, 0.09, 0.09, 0.12, "sine");
  }

  /**
   * Discrete tactical chime when a Pomodoro operation/break cycle completes
   */
  public playPomodoroChime() {
    if (!this.enabled) return;
    this.scheduleTone(880, 0, 0.12, 0.11, "triangle");
    this.scheduleTone(1174.66, 0.15, 0.12, 0.11, "triangle");
    this.scheduleTone(1318.51, 0.3, 0.22, 0.12, "sine");
  }

  /**
   * Subtle tactical click for QAP / Card Flip feedback
   */
  public playTacticalClick() {
    if (!this.enabled) return;
    this.scheduleTone(980, 0, 0.035, 0.06, "sine");
  }
}

export const radioAudio = new RadioAudioEngine();
