import { inZone, step, type GameEvent, type GameState } from '../src/index';

/** Avança sem clicar até a faixa entrar sob o ponteiro e então clica. Devolve os eventos do clique. */
export function hitNext(s: GameState): GameEvent[] {
  for (let i = 0; i < 100_000; i++) {
    if (inZone(s.needle, s.zoneCentre, s.zoneWidth)) return step(s, true);
    const ev = step(s, false);
    if (ev.some((e) => e.type === 'tooLate')) throw new Error('perdeu a faixa');
  }
  throw new Error('faixa nunca chegou');
}

/** Clica num ponto fora da faixa. */
export function missNow(s: GameState): GameEvent[] {
  while (inZone(s.needle, s.zoneCentre, s.zoneWidth)) step(s, false);
  return step(s, true);
}

export const types = (ev: GameEvent[]) => ev.map((e) => e.type);
