import { createGame, stepQuiet } from './sim';

export type ReplayResult =
  | { ok: true; score: number; safes: number; ticks: number }
  | { ok: false; reason: 'bad_ticks' | 'too_long' };

/**
 * Refaz uma partida a partir da seed e dos ticks em que houve clique (tick contado a partir de 1,
 * igual a `state.tick` depois do passo). Usado pelo servidor para validar a pontuação.
 */
export function replay(seed: number, pressTicks: readonly number[], maxTicks: number): ReplayResult {
  for (let i = 0; i < pressTicks.length; i++) {
    const t = pressTicks[i]!;
    if (!Number.isInteger(t) || t < 1 || (i > 0 && t <= pressTicks[i - 1]!)) return { ok: false, reason: 'bad_ticks' };
  }
  const s = createGame(seed);
  let next = 0;
  while (!s.over) {
    if (s.tick >= maxTicks) return { ok: false, reason: 'too_long' };
    const pressed = pressTicks[next] === s.tick + 1;
    if (pressed) next++;
    stepQuiet(s, pressed);
  }
  if (next !== pressTicks.length) return { ok: false, reason: 'bad_ticks' };
  return { ok: true, score: s.score, safes: s.safes, ticks: s.tick };
}
