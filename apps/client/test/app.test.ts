import { expect, test } from 'vitest';
import { inZone, replay } from '@cofre/core';
import { App } from '../src/screens';
import type { Sfx } from '../src/audio';
import type { FinishResponse, Services } from '../src/services';

const fakeCtx = { createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) } as unknown as CanvasRenderingContext2D;
const silent = new Proxy({}, { get: () => () => {} }) as Sfx;
const flush = () => new Promise((r) => setTimeout(r, 0));

/** Joga até o fim pelo App (clique quando a faixa está no ponteiro, até `hits`; depois deixa passar). */
async function playToEnd(app: App, hits: number) {
  let done = 0;
  for (let i = 0; i < 200_000 && app.screen === 'playing'; i++) {
    const g = app.game!;
    if (done < hits && inZone(g.needle, g.zoneCentre, g.zoneWidth)) { app.press(0, 0); done++; }
    app.update(1 / 120);
  }
}

function services() {
  let resolveFinish: (r: FinishResponse) => void = () => {};
  const calls = { start: 0, finish: [] as number[][] };
  const s: Services = {
    startRun: async () => { calls.start++; return { runId: `r${calls.start}`, seed: 777 }; },
    finishRun: (_id, presses) => { calls.finish.push(presses); return new Promise((r) => { resolveFinish = r; }); },
    leaderboard: async () => ({ top: [], me: { position: null, best: null } }),
  };
  return { s, calls, resolve: (r: FinishResponse) => resolveFinish(r) };
}

test('cliques gravados pelo App reproduzem a mesma pontuação no replay do servidor', async () => {
  const svc = services();
  const app = new App(fakeCtx, silent, svc.s);
  app.press(160, 60);
  await flush();
  await playToEnd(app, 7);
  expect(app.screen).toBe('gameover');
  const r = replay(777, svc.calls.finish[0]!, 1e7);
  expect(r).toMatchObject({ ok: true, score: app.game!.score, safes: app.game!.safes });
});

test('não inicia outra partida enquanto o resultado anterior ainda está sendo enviado', async () => {
  const svc = services();
  const app = new App(fakeCtx, silent, svc.s);
  app.press(160, 60);
  await flush();
  await playToEnd(app, 2);
  app.update(2); // passa da trava de 0,8 s
  app.press(160, 60);
  await flush();
  expect(svc.calls.start).toBe(1);
  expect(app.screen).toBe('gameover');
  svc.resolve({ score: 1, safes: 0, position: 1 });
  await flush();
  app.press(160, 60);
  await flush();
  expect(svc.calls.start).toBe(2);
  expect(app.screen).toBe('playing');
});

test('ponteiro desenhado é interpolado entre os dois últimos passos', async () => {
  const svc = services();
  const app = new App(fakeCtx, silent, svc.s);
  app.press(160, 60);
  await flush();
  app.update(1 / 120);           // 1 passo
  const prev = app.game!.needle;
  app.update(1 / 120);           // mais 1 passo
  const cur = app.game!.needle;
  app.update(0.5 / 120);         // meio passo acumulado, sem passo novo
  expect(app.game!.needle).toBe(cur);
  expect(app.displayNeedle()).toBeCloseTo(prev + (cur - prev) * 0.5, 5);
});

test('envia o estado da partida para a sala nos eventos', async () => {
  const svc = services();
  const app = new App(fakeCtx, silent, svc.s);
  const sent: { status: string; score: number; lives: number }[] = [];
  app.setRoom({ send: (m) => sent.push(m) });
  expect(sent.at(-1)).toMatchObject({ status: 'menu' });
  app.press(160, 60);
  await flush();
  expect(sent.at(-1)).toMatchObject({ status: 'playing', score: 0, lives: 3 });
  await playToEnd(app, 2);
  const playing = sent.filter((m) => m.status === 'playing');
  expect(playing.length).toBeGreaterThanOrEqual(3); // início + 2 acertos (+ erros)
  expect(sent.at(-1)).toMatchObject({ status: 'over', score: app.game!.score, lives: 0 });
});

import { ApiError } from '../src/api';

test.each([
  [new ApiError(429, 'too_many_runs'), 'MUITAS PARTIDAS: ESPERE UM POUCO'],
  [new ApiError(503, 'discord_unavailable'), 'DISCORD INSTAVEL: TENTE DE NOVO'],
  [new TypeError('Failed to fetch'), 'SEM CONEXAO COM O SERVIDOR'],
])('mensagem clara quando não consegue iniciar a partida (%s)', async (err, msg) => {
  const s: Services = {
    startRun: async () => { throw err; },
    finishRun: async () => ({ score: 0, safes: 0, position: null }),
    leaderboard: async () => ({ top: [], me: { position: null, best: null } }),
  };
  const app = new App(fakeCtx, silent, s);
  app.press(160, 60);
  await flush();
  expect(app.screen).toBe('title');
  expect(app.startError).toBe(msg);
});
