import { describe, expect, test } from 'vitest';
import { createGame, inZone, step, wrap360 } from '../src/index';
import { hitNext, missNow, types } from './helpers';

describe('createGame', () => {
  test('estado inicial do original', () => {
    const s = createGame(7);
    expect(s.lives).toBe(3);
    expect(s.speed).toBe(110);
    expect(s.zoneWidth).toBe(46);
    expect(s.dir).toBe(1);
    expect(s.needle).toBe(0);
    expect(s.score).toBe(0);
    expect(s.over).toBe(false);
  });
  test('faixa inicial determinística e entre 100° e 300° à frente', () => {
    const a = createGame(7), b = createGame(7);
    expect(a.zoneCentre).toBe(b.zoneCentre);
    expect(a.zoneCentre).toBeGreaterThanOrEqual(100);
    expect(a.zoneCentre).toBeLessThan(300);
  });
});

describe('step', () => {
  test('ponteiro anda speed·DT no sentido atual', () => {
    const s = createGame(1);
    step(s, false);
    expect(s.needle).toBeCloseTo(110 / 120);
    expect(s.tick).toBe(1);
  });

  test('acerto: pontos, inversão de sentido e nova dificuldade', () => {
    const s = createGame(3);
    const ev = hitNext(s);
    const hit = ev.find((e) => e.type === 'hit');
    expect(hit).toMatchObject({ type: 'hit', points: 10, perfect: false, mult: 1 });
    expect(s.dir).toBe(-1);
    expect(s.speed).toBe(116);
    expect(s.zoneWidth).toBeCloseTo(44.6);
    expect(s.clicks).toBe(1);
    expect(s.wasInZone).toBe(false);
  });

  test('nova faixa fica entre 100° e 300° à frente no novo sentido', () => {
    const s = createGame(3);
    hitNext(s);
    const ahead = wrap360((s.needle - s.zoneCentre) * 1); // dir = -1: à frente é ângulo decrescente
    expect(ahead).toBeGreaterThanOrEqual(100);
    expect(ahead).toBeLessThanOrEqual(300);
  });

  test('perfect dobra os pontos e conta a sequência', () => {
    const s = createGame(3);
    // posiciona o ponteiro exatamente sobre o centro, logo antes do passo
    s.needle = wrap360(s.zoneCentre - s.speed / 120);
    const ev = step(s, true);
    expect(ev.find((e) => e.type === 'hit')).toMatchObject({ perfect: true, points: 20, mult: 1 });
    expect(s.perfectStreak).toBe(1);
  });

  test('erro: perde vida e zera a sequência', () => {
    const s = createGame(5);
    s.perfectStreak = 4;
    const ev = missNow(s);
    expect(types(ev)).toEqual(['miss']);
    expect(s.lives).toBe(2);
    expect(s.perfectStreak).toBe(0);
  });

  test('atravessar a faixa sem clicar gera exatamente um TOO LATE', () => {
    const s = createGame(9);
    let tooLate = 0;
    const startLives = s.lives;
    for (let i = 0; i < 600 && tooLate === 0; i++) {
      tooLate += step(s, false).filter((e) => e.type === 'tooLate').length;
    }
    expect(tooLate).toBe(1);
    expect(s.lives).toBe(startLives - 1);
    expect(inZone(s.needle, s.zoneCentre, s.zoneWidth)).toBe(false);
  });

  test('clique no tick em que o ponteiro sai da faixa gera uma única penalidade', () => {
    const s = createGame(11);
    s.wasInZone = true;
    // depois do passo, o ponteiro fica logo fora da borda
    s.needle = wrap360(s.zoneCentre + s.zoneWidth / 2 - 0.01);
    const ev = step(s, true);
    expect(types(ev)).toEqual(['miss']);
    expect(s.lives).toBe(2);
  });

  test('4 acertos abrem o cofre com bônus', () => {
    const s = createGame(21);
    const all = [hitNext(s), hitNext(s), hitNext(s), hitNext(s)].flat();
    const opened = all.filter((e) => e.type === 'safeOpened');
    expect(opened).toEqual([{ type: 'safeOpened', safes: 1, bonus: 100 }]);
    expect(s.safes).toBe(1);
    expect(s.clicksThisSafe).toBe(0);
    const hitSum = all.reduce((a, e) => a + (e.type === 'hit' ? e.points : 0), 0);
    expect(s.score).toBe(hitSum + 100);
  });

  test('tick30 a cada 30° percorridos', () => {
    const s = createGame(2);
    s.zoneCentre = 359; // longe do caminho
    let n = 0;
    for (let i = 0; i < 120; i++) n += step(s, false).filter((e) => e.type === 'tick30').length;
    // 110°/s por 1 s percorre de 0° a 110°: cruza 30, 60 e 90
    expect(n).toBe(3);
  });

  test('3 erros encerram o jogo e step vira no-op', () => {
    const s = createGame(4);
    missNow(s); missNow(s);
    const ev = missNow(s);
    expect(ev).toContainEqual({ type: 'gameOver', score: s.score, safes: 0 });
    expect(s.over).toBe(true);
    const snapshot = { ...s };
    expect(step(s, true)).toEqual([]);
    expect(s.tick).toBe(snapshot.tick);
    expect(s.lives).toBe(0);
  });
});
