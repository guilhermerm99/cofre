// Efeitos sonoros sintetizados com WebAudio (nenhum arquivo de som).
type Note = { f: number; to?: number; t: number; dur: number; type?: OscillatorType; vol?: number };

export class Sfx {
  private ctx: AudioContext | null = null;
  muted = false;

  /** Precisa ser chamado dentro de um gesto do usuário (política de autoplay). */
  unlock(): void {
    try {
      this.ctx ??= new AudioContext();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      this.ctx = null;
    }
  }

  private play(notes: Note[]): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = n.type ?? 'square';
      osc.frequency.setValueAtTime(n.f, now + n.t);
      if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, now + n.t + n.dur);
      const v = n.vol ?? 0.08;
      gain.gain.setValueAtTime(v, now + n.t);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.t + n.dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.dur + 0.02);
    }
  }

  tick(): void { this.play([{ f: 1900, t: 0, dur: 0.012, vol: 0.025 }]); }
  hit(): void { this.play([{ f: 660, to: 990, t: 0, dur: 0.07 }]); }
  perfect(): void { this.play([{ f: 990, t: 0, dur: 0.05 }, { f: 1480, t: 0.05, dur: 0.08 }]); }
  alarm(): void {
    this.play([
      { f: 240, to: 150, t: 0, dur: 0.14, type: 'sawtooth', vol: 0.09 },
      { f: 240, to: 150, t: 0.16, dur: 0.14, type: 'sawtooth', vol: 0.09 },
    ]);
  }
  safe(): void { this.play([523, 659, 784, 1047].map((f, i) => ({ f, t: i * 0.07, dur: 0.1, vol: 0.07 }))); }
  gameOver(): void { this.play([392, 330, 262, 196].map((f, i) => ({ f, t: i * 0.12, dur: 0.16, type: 'triangle', vol: 0.12 }))); }
}
