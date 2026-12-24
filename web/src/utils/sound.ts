class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public enabled = true;

  private getCtx(): AudioContext | null {
    if (!this.enabled) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gain = 0.14,
    delay = 0,
    endFreq?: number
  ) {
    const ctx = this.getCtx();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noiseBurst(
    duration: number,
    filterFreq: number,
    q: number,
    gain: number,
    delay = 0
  ) {
    const ctx = this.getCtx();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.setValueAtTime(q, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  /** Crisp UI click for website buttons & controls */
  uiClick() {
    this.tone(920, 0.035, 'triangle', 0.08, 0, 620);
  }

  /** Generic ATM beep */
  beep() {
    this.tone(1320, 0.065, 'triangle', 0.14, 0);
  }

  /** Side bezel ATM key beep */
  sideKey() {
    this.tone(1160, 0.06, 'sine', 0.14, 0);
    this.tone(1740, 0.04, 'triangle', 0.06, 0.01);
  }

  /** Physical 3D EPP keypad press sound */
  keyPress(key?: string) {
    if (key === 'ENTER') {
      this.tone(980, 0.055, 'triangle', 0.15, 0);
      this.tone(1480, 0.09, 'triangle', 0.15, 0.055);
    } else if (key === 'CLEAR' || key === 'BACK') {
      this.tone(760, 0.05, 'triangle', 0.13, 0, 520);
    } else if (key === 'CANCEL') {
      this.tone(440, 0.08, 'sawtooth', 0.11, 0);
      this.tone(330, 0.12, 'sawtooth', 0.11, 0.08);
    } else {
      // Crisp real ATM piezo beep + tactile click
      this.tone(1380, 0.055, 'sine', 0.14, 0);
      this.noiseBurst(0.018, 2200, 1.5, 0.06, 0);
    }
  }

  cardInsert() {
    this.noiseBurst(0.14, 900, 1.2, 0.09, 0);
    this.tone(540, 0.08, 'sine', 0.14, 0.04);
    this.tone(820, 0.12, 'sine', 0.14, 0.12);
  }

  cardEject() {
    this.noiseBurst(0.14, 800, 1.2, 0.09, 0);
    this.tone(1040, 0.07, 'sine', 0.13, 0.05);
    this.tone(1040, 0.07, 'sine', 0.13, 0.17);
    this.tone(780, 0.11, 'sine', 0.13, 0.29);
  }

  success() {
    this.tone(660, 0.09, 'triangle', 0.14, 0);
    this.tone(880, 0.09, 'triangle', 0.14, 0.08);
    this.tone(1320, 0.18, 'triangle', 0.16, 0.16);
  }

  /**
   * Real ATM Phase 1: played the instant the ATM begins checking cash inventory
   * (relay solenoid clack + belt/roller motor spin-up + cassette picker engage).
   */
  startCashCheck() {
    const ctx = this.getCtx();
    if (!ctx) return;

    // 1. Heavy metallic solenoid latch click ("clack")
    this.noiseBurst(0.028, 1250, 2.2, 0.22, 0);
    this.tone(110, 0.04, 'triangle', 0.14, 0, 58);

    // 2. Brushless feeder motor & rubber belt spin-up hum
    this.tone(86, 0.55, 'sawtooth', 0.045, 0.03, 158);
    this.tone(172, 0.52, 'triangle', 0.055, 0.04, 316);
    this.tone(520, 0.45, 'sine', 0.018, 0.06, 740);
    this.noiseBurst(0.45, 420, 0.9, 0.055, 0.05);

    // 3. Cassette picker pre-check flutter (2 quick sensor ticks)
    this.noiseBurst(0.03, 2800, 2.4, 0.1, 0.24);
    this.noiseBurst(0.03, 3100, 2.4, 0.1, 0.34);
  }

  /**
   * Real ATM Phase 2: high-speed note-by-note thickness/optical checking &
   * counting flutter ("brrr-thwip-thwip-thwip"), shutter slide, and chime.
   */
  dispenseCash(noteCount: number) {
    // 1. Sustained roller drive motor hum during bill feed
    const ticks = Math.min(Math.max(noteCount, 2), 14);
    const feedDuration = 0.12 + ticks * 0.062;
    this.tone(148, feedDuration, 'sawtooth', 0.04, 0, 165);
    this.tone(296, feedDuration, 'triangle', 0.04, 0, 320);
    this.noiseBurst(feedDuration, 520, 0.8, 0.05, 0);

    // 2. Rapid paper bill snap + optical thickness sensor tick per note
    for (let i = 0; i < ticks; i++) {
      const jitter = (i % 2 === 0 ? 0.004 : -0.003);
      const t = 0.04 + i * 0.062 + jitter;
      // Paper friction "thwip"
      this.noiseBurst(0.042, 2700 + (i % 3) * 420, 2.1, 0.2, t);
      // Rubber roller thud
      this.tone(165 + (i % 4) * 18, 0.03, 'triangle', 0.09, t, 95);
      // High optical/magnetic validator micro-tick
      this.tone(3600 + (i % 2) * 350, 0.012, 'sine', 0.022, t + 0.012);
    }

    // 3. Motorized dispenser shutter slide open + classic "collect cash" chime
    const shutterAt = feedDuration + 0.04;
    this.noiseBurst(0.035, 1100, 1.8, 0.16, shutterAt);
    this.tone(240, 0.14, 'triangle', 0.07, shutterAt + 0.02, 410);
    this.noiseBurst(0.12, 680, 1.1, 0.1, shutterAt + 0.03);

    const chimeStart = shutterAt + 0.18;
    this.tone(880, 0.09, 'sine', 0.15, chimeStart);
    this.tone(1175, 0.09, 'sine', 0.15, chimeStart + 0.09);
    this.tone(1568, 0.24, 'sine', 0.17, chimeStart + 0.18);
  }

  /** Paper shuffle sound when fanning out or folding 3D notes */
  fanNotes() {
    for (let i = 0; i < 4; i++) {
      this.noiseBurst(0.04, 2400 + i * 350, 1.8, 0.14, i * 0.032);
    }
  }

  /** Thermal receipt printer head zip + paper cutter click */
  printReceipt() {
    for (let i = 0; i < 6; i++) {
      const t = i * 0.055;
      this.noiseBurst(0.045, 3200 + (i % 2) * 600, 2.2, 0.09, t);
      this.tone(1600 + (i % 2) * 220, 0.03, 'square', 0.03, t);
    }
    this.noiseBurst(0.06, 1400, 1.2, 0.13, 0.35);
  }

  error() {
    this.tone(240, 0.15, 'sawtooth', 0.13, 0);
    this.tone(180, 0.24, 'sawtooth', 0.13, 0.16);
  }
}

export const sound = new SoundEngine();

export const DENOM_COLORS: Record<number, { bg: string; hex: string; border: string; label: string }> = {
  500: { bg: 'rgba(139, 92, 246, 0.22)', hex: '#9f7aea', border: '#a78bfa', label: 'Stone Violet' },
  400: { bg: 'rgba(236, 72, 153, 0.22)', hex: '#ec4899', border: '#f472b6', label: 'Ruby Magenta' },
  200: { bg: 'rgba(245, 158, 11, 0.22)', hex: '#f59e0b', border: '#fbbf24', label: 'Amber Gold' },
  100: { bg: 'rgba(99, 102, 241, 0.22)', hex: '#6366f1', border: '#818cf8', label: 'Lavender Indigo' },
  50: { bg: 'rgba(6, 182, 212, 0.22)', hex: '#06b6d4', border: '#22d3ee', label: 'Fluorescent Cyan' },
  20: { bg: 'rgba(132, 204, 22, 0.22)', hex: '#84cc16', border: '#a3e635', label: 'Lime Green' },
  10: { bg: 'rgba(217, 119, 6, 0.22)', hex: '#d97706', border: '#f59e0b', label: 'Chocolate Bronze' },
};

export function getDenomColor(d: number) {
  return (
    DENOM_COLORS[d] || {
      bg: 'rgba(16, 185, 129, 0.2)',
      hex: '#10b981',
      border: '#34d399',
      label: 'Currency Note',
    }
  );
}
