import { describe, expect, test } from 'vitest';
import {
  CLICKS_PER_SAFE, DT, MAX_STEPS_PER_FRAME, START_LIVES,
  angleDelta, hitPoints, inZone, isPerfect, mulberry32, multiplierFor,
  safeBonus, speedFor, wrap360, zoneWidthFor,
} from '../src/index';

describe('constantes', () => {
  test('valores do original', () => {
    expect(START_LIVES).toBe(3);
    expect(CLICKS_PER_SAFE).toBe(4);
    expect(DT).toBe(1 / 120);
    expect(MAX_STEPS_PER_FRAME).toBe(6);
  });
});

describe('ângulos', () => {
  test('wrap360 normaliza para [0,360)', () => {
    expect(wrap360(370)).toBe(10);
    expect(wrap360(-10)).toBe(350);
    expect(wrap360(360)).toBe(0);
  });
  test('angleDelta fica em [-180,180]', () => {
    expect(angleDelta(350, 10)).toBe(20);
    expect(angleDelta(10, 350)).toBe(-20);
  });
});

describe('dificuldade', () => {
  test('velocidade', () => {
    expect(speedFor(0, 0)).toBe(110);
    expect(speedFor(10, 2)).toBe(190);
    expect(speedFor(100, 10)).toBe(420);
  });
  test('largura da faixa', () => {
    expect(zoneWidthFor(0)).toBe(46);
    expect(zoneWidthFor(10)).toBeCloseTo(32);
    expect(zoneWidthFor(40)).toBe(14);
  });
});

describe('faixa', () => {
  test('inZone atravessando 0/360', () => {
    expect(inZone(3, 355, 30)).toBe(true);
    expect(inZone(20, 355, 30)).toBe(false);
  });
  test('borda da faixa é inclusiva', () => {
    expect(inZone(115, 100, 30)).toBe(true);
    expect(inZone(115.01, 100, 30)).toBe(false);
  });
  test('perfect = 18% da largura', () => {
    expect(isPerfect(105.4, 100, 30)).toBe(true);
    expect(isPerfect(105.5, 100, 30)).toBe(false);
  });
});

describe('pontuação', () => {
  test('multiplicador', () => {
    expect([0, 2, 3, 5, 6, 12, 30].map(multiplierFor)).toEqual([1, 1, 2, 2, 3, 5, 5]);
  });
  test('pontos por acerto e bônus de cofre', () => {
    expect(hitPoints(0, false, 1)).toBe(10);
    expect(hitPoints(2, true, 3)).toBe(180);
    expect(safeBonus(3)).toBe(300);
  });
});

describe('rng', () => {
  test('determinístico por seed', () => {
    const a = mulberry32(42), b = mulberry32(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
  test('seeds diferentes divergem e valores ficam em [0,1)', () => {
    const a = mulberry32(1), b = mulberry32(2);
    const xs = Array.from({ length: 1000 }, a);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(a()).not.toBe(b());
  });
});

describe('wrap360 rápido', () => {
  test('igual ao cálculo com % bit a bit', () => {
    const ref = (a: number) => { const r = a % 360; return r < 0 ? r + 360 : r === 0 ? 0 : r; };
    const rnd = mulberry32(9);
    const samples = [0, -0, 360, -360, 720, -720, 359.9999999, -1e-12, 1e-12, 719.999, -359.999, 1e6, -1e6];
    for (let i = 0; i < 200000; i++) samples.push((rnd() - 0.5) * 2000);
    for (const a of samples) expect(Object.is(wrap360(a), ref(a))).toBe(true);
  });
});
