import { expect, test } from 'vitest';
import { fitViewport } from '../src/viewport';

test('ocupa a maior área possível mantendo 4:3, mesmo com escala fracionária', () => {
  const v = fitViewport(1590, 680);
  expect(v.scale).toBeCloseTo(680 / 240);
  expect(v.width).toBe(Math.round(320 * v.scale));
  expect(v.height).toBe(680);
  expect(v.x).toBe(Math.floor((1590 - v.width) / 2));
  expect(v.y).toBe(0);
});

test('limitado pela largura numa tela em pé (celular)', () => {
  const v = fitViewport(390, 844);
  expect(v.scale).toBeCloseTo(390 / 320);
  expect(v.width).toBe(390);
  expect(v.x).toBe(0);
});

test('janela menor que a resolução lógica não quebra', () => {
  const v = fitViewport(100, 50);
  expect(v.scale).toBeGreaterThan(0);
  expect(v.width).toBeLessThanOrEqual(100);
  expect(v.height).toBeLessThanOrEqual(50);
});

test('tamanho zero (aba oculta) devolve escala mínima positiva', () => {
  expect(fitViewport(0, 0).scale).toBeGreaterThan(0);
});

import { boardLayout } from '../src/viewport';

test('placar ao lado em tela larga, com o conjunto centralizado', () => {
  const g = fitViewport(1590, 680);
  const b = boardLayout(1590, 680, g);
  expect(b.mode).toBe('side');
  if (b.mode !== 'side') return;
  expect(b.width).toBe(Math.round(100 * g.scale));
  expect(b.height).toBe(g.height);
  expect(b.x).toBeGreaterThan(b.gameX + g.width);
  expect(b.x + b.width).toBeLessThanOrEqual(1590);
  expect(b.gameX).toBe(Math.floor((1590 - (b.x + b.width - b.gameX)) / 2));
});

test('placar sobreposto em tela estreita (celular)', () => {
  expect(boardLayout(390, 844, fitViewport(390, 844)).mode).toBe('overlay');
});
