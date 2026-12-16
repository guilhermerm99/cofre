import { describe, expect, test } from 'vitest';
import { createGame, inZone, replay, step } from '../src/index';

/** Joga uma partida automática: acerta N vezes e depois erra até acabar. Devolve seed, cliques e resultado. */
function playScripted(seed: number, hits: number) {
  const s = createGame(seed);
  const presses: number[] = [];
  let done = 0;
  while (!s.over) {
    const shouldPress = done < hits ? inZone(s.needle, s.zoneCentre, s.zoneWidth) : !inZone(s.needle, s.zoneCentre, s.zoneWidth);
    if (shouldPress) { presses.push(s.tick + 1); done++; }
    step(s, shouldPress);
  }
  return { presses, score: s.score, safes: s.safes, ticks: s.tick };
}

describe('replay', () => {
  test('reproduz a partida exatamente', () => {
    const p = playScripted(1234, 9);
    expect(p.score).toBeGreaterThan(0);
    expect(replay(1234, p.presses, 1e6)).toEqual({ ok: true, score: p.score, safes: p.safes, ticks: p.ticks });
  });
  test('outra seed dá resultado diferente', () => {
    const p = playScripted(1234, 9);
    const r = replay(999, p.presses, 1e6);
    expect(r.ok && r.score === p.score && r.ticks === p.ticks).toBe(false);
  });
  test('ticks fora de ordem ou repetidos', () => {
    expect(replay(1, [5, 3], 1e6)).toEqual({ ok: false, reason: 'bad_ticks' });
    expect(replay(1, [5, 5], 1e6)).toEqual({ ok: false, reason: 'bad_ticks' });
    expect(replay(1, [0], 1e6)).toEqual({ ok: false, reason: 'bad_ticks' });
  });
  test('clique depois do game over', () => {
    const p = playScripted(42, 0);
    expect(replay(42, [...p.presses, p.ticks + 10], 1e6)).toEqual({ ok: false, reason: 'bad_ticks' });
  });
  test('sem cliques a partida acaba sozinha por TOO LATE', () => {
    const r = replay(1, [], 1e6);
    expect(r.ok && r.score === 0).toBe(true);
  });
  test('limite curto de ticks', () => {
    expect(replay(1, [], 100)).toEqual({ ok: false, reason: 'too_long' });
  });
  test('excede maxTicks', () => {
    const p = playScripted(7, 3);
    expect(replay(7, p.presses, p.ticks - 1)).toEqual({ ok: false, reason: 'too_long' });
  });
});

describe('replay rápido', () => {
  test('coincide com a simulação passo a passo em 200 partidas variadas', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const p = playScripted(seed, seed % 23);
      expect(replay(seed, p.presses, 1e7)).toEqual({ ok: true, score: p.score, safes: p.safes, ticks: p.ticks });
    }
  });
});
