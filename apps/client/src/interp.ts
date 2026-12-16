import { angleDelta, wrap360 } from '@cofre/core';

/** Ângulo entre `from` e `to` pelo caminho mais curto; t=0 dá `from`, t=1 dá `to`. Só para desenho. */
export function lerpAngle(from: number, to: number, t: number): number {
  return wrap360(from + angleDelta(from, to) * t);
}
