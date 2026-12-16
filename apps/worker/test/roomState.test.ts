import { describe, expect, test } from 'vitest';
import { RateLimiter, buildRoster, sanitizeState, type RosterEntry } from '../src/roomState';

describe('sanitizeState', () => {
  test('aceita mensagem válida', () => {
    expect(sanitizeState({ type: 'state', status: 'playing', score: 120, safes: 1, lives: 2 }))
      .toEqual({ type: 'state', status: 'playing', score: 120, safes: 1, lives: 2 });
  });
  test('rejeita lixo', () => {
    for (const bad of [null, 'x', {}, { type: 'other', status: 'playing', score: 1, safes: 0, lives: 3 },
      { type: 'state', status: 'dancing', score: 1, safes: 0, lives: 3 },
      { type: 'state', status: 'playing', score: -1, safes: 0, lives: 3 },
      { type: 'state', status: 'playing', score: Number.NaN, safes: 0, lives: 3 },
      { type: 'state', status: 'playing', score: 1.5, safes: 0, lives: 3 },
      { type: 'state', status: 'playing', score: 1, safes: 0, lives: 7 },
      { type: 'state', status: 'playing', score: 10_000_001, safes: 0, lives: 3 },
      { type: 'state', status: 'playing', score: 1, lives: 3 }]) {
      expect(sanitizeState(bad)).toBeNull();
    }
  });
});

const e = (uid: string, score: number, name = uid): RosterEntry => ({ uid, name, avatar: null, status: 'playing', score, safes: 0, lives: 3 });

describe('buildRoster', () => {
  test('mesma pessoa em duas abas aparece uma vez, com a conexão mais recente', () => {
    const r = buildRoster([{ entry: e('a', 10), joinedAt: 1 }, { entry: e('a', 99), joinedAt: 2 }, { entry: e('b', 50), joinedAt: 1 }]);
    expect(r.map((x) => [x.uid, x.score])).toEqual([['a', 99], ['b', 50]]);
  });
  test('ordena por pontos e depois por nome', () => {
    const r = buildRoster([{ entry: e('c', 5, 'zeca'), joinedAt: 1 }, { entry: e('d', 5, 'ana'), joinedAt: 1 }, { entry: e('x', 9), joinedAt: 1 }]);
    expect(r.map((x) => x.uid)).toEqual(['x', 'd', 'c']);
  });
});

describe('RateLimiter', () => {
  test('20 por segundo', () => {
    const rl = new RateLimiter(20);
    for (let i = 0; i < 20; i++) expect(rl.allow(1000)).toBe(true);
    expect(rl.allow(1500)).toBe(false);
    expect(rl.allow(2001)).toBe(true);
  });
  test('estado serializável (sobrevive à hibernação)', () => {
    const rl = new RateLimiter(2);
    rl.allow(0); rl.allow(0);
    const copy = RateLimiter.from(JSON.parse(JSON.stringify(rl.toJSON())));
    expect(copy.allow(10)).toBe(false);
  });
});
