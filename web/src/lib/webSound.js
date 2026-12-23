class WebOrderBell {
  constructor() {
    this.intervalId = null;
    this.ctx = null;
  }

  ensureContext() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  // Browsers stay silent until the page has been clicked once
  isBlocked() {
    const ctx = this.ensureContext();
    return Boolean(ctx) && ctx.state !== 'running';
  }

  playChimeOnce() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const strikes = [
      { time: 0.0, freqs: [1046.5, 1567.98] },
      { time: 0.28, freqs: [1318.5, 1975.5] },
    ];

    for (const s of strikes) {
      for (const f of s.freqs) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + s.time);

        gain.gain.setValueAtTime(0.0001, now + s.time);
        gain.gain.exponentialRampToValueAtTime(0.18, now + s.time + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + s.time + 0.55);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + s.time);
        osc.stop(now + s.time + 0.6);
      }
    }
  }

  startLoop() {
    if (this.intervalId) return;
    this.playChimeOnce();
    this.intervalId = window.setInterval(() => {
      this.playChimeOnce();
    }, 1800);
  }

  stopLoop() {
    if (this.intervalId) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }
}

export const webOrderBell = new WebOrderBell();
