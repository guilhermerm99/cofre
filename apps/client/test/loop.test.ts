import { describe, expect, test } from 'vitest';
import { FixedLoop } from '../src/loop';

function make() {
  const calls: boolean[] = [];
  return { loop: new FixedLoop((p) => calls.push(p)), calls };
}

describe('FixedLoop', () => {
  test('1/60 s executa 2 passos de 1/120', () => {
    const { loop, calls } = make();
    expect(loop.advance(1 / 60)).toBe(2);
    expect(calls).toEqual([false, false]);
  });
  test('resto acumula entre frames', () => {
    const { loop } = make();
    expect(loop.advance(0.005)).toBe(0);
    expect(loop.advance(0.005)).toBe(1);
  });
  test('dt enorme (aba em segundo plano) executa no máximo 6 passos e descarta o resto', () => {
    const { loop } = make();
    expect(loop.advance(5)).toBe(6);
    expect(loop.advance(0)).toBe(0);
  });
  test('vários cliques antes do passo viram um só, no primeiro passo', () => {
    const { loop, calls } = make();
    loop.queuePress();
    loop.queuePress();
    loop.advance(3 / 120);
    expect(calls).toEqual([true, false, false]);
  });
  test('clique sem passo no frame fica guardado para o próximo passo', () => {
    const { loop, calls } = make();
    loop.queuePress();
    loop.advance(0.001);
    expect(calls).toEqual([]);
    loop.advance(1 / 120);
    expect(calls).toEqual([true]);
  });
  test('dt negativo ou NaN é ignorado', () => {
    const { loop } = make();
    expect(loop.advance(-1)).toBe(0);
    expect(loop.advance(Number.NaN)).toBe(0);
  });
});
