import { expect, test } from 'vitest';
import { callPosition } from '../src/render/board';
import type { RosterEntry } from '../src/room';

const p = (uid: string, status: RosterEntry['status'], score: number): RosterEntry => ({ uid, name: uid, avatar: null, status, score, safes: 0, lives: 0 });

test('posição na call entre quem já terminou', () => {
  const r = [p('a', 'over', 500), p('b', 'over', 900), p('c', 'playing', 2000), p('d', 'over', 100)];
  expect(callPosition(r, 'a')).toBe(2);
  expect(callPosition(r, 'b')).toBe(1);
  expect(callPosition(r, 'd')).toBe(3);
});
test('sem posição se ainda jogando, fora da lista ou sozinho', () => {
  const r = [p('a', 'over', 500), p('c', 'playing', 2000)];
  expect(callPosition(r, 'c')).toBeNull();
  expect(callPosition(r, 'z')).toBeNull();
  expect(callPosition(r, null)).toBeNull();
  expect(callPosition([p('a', 'over', 5)], 'a')).toBeNull();
});

import { OVERLAY_Y } from '../src/render/board';
import { POP_SCALE, POP_Y } from '../src/screens';
import { GLYPH_H } from '../src/render/font';

test('placar sobreposto fica abaixo do texto de aviso (TOO LATE, PERFECT...)', () => {
  expect(OVERLAY_Y).toBeGreaterThanOrEqual(POP_Y + GLYPH_H * POP_SCALE + 2);
});
