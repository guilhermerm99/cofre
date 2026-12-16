import { DT, MAX_STEPS_PER_FRAME } from '@cofre/core';

/**
 * Acumulador de passo fixo. Converte o tempo real de cada frame em passos de DT, no máximo
 * MAX_STEPS_PER_FRAME por frame (o excedente é descartado, como o clamp de 0,05 s do original).
 * Um clique é entregue no próximo passo executado; cliques repetidos antes dele contam como um.
 */
export class FixedLoop {
  private acc = 0;
  private pendingPress = false;

  constructor(private readonly onStep: (pressed: boolean) => void) {}

  queuePress(): void {
    this.pendingPress = true;
  }

  advance(realDtSec: number): number {
    if (!(realDtSec > 0)) return 0;
    this.acc += realDtSec;
    let steps = Math.floor(this.acc / DT + 1e-9);
    if (steps > MAX_STEPS_PER_FRAME) {
      steps = MAX_STEPS_PER_FRAME;
      this.acc = 0;
    } else {
      this.acc = Math.max(0, this.acc - steps * DT);
    }
    for (let i = 0; i < steps; i++) {
      const pressed = this.pendingPress;
      this.pendingPress = false;
      this.onStep(pressed);
    }
    return steps;
  }

  /** Fração [0,1) já acumulada rumo ao próximo passo; usada para interpolar o desenho entre passos. */
  get alpha(): number {
    return Math.min(this.acc * (1 / DT), 0.999999);
  }

  reset(): void {
    this.acc = 0;
    this.pendingPress = false;
  }
}
