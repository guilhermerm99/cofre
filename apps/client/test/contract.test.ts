import { expect, test } from 'vitest';
import { DT, createGame, inZone, step } from '@cofre/core';
import { handle } from '../../worker/src/api';
import { MemoryRepo } from '../../worker/src/repo';
import { deriveTicketKey } from '../../worker/src/ticket';
import { ApiClient } from '../src/api';

// Contrato cliente↔servidor: ApiClient falando com o handler real do Worker (sem rede).
test('fluxo completo: abrir run, jogar, finalizar e ver ranking', async () => {
  let clock = 0;
  const deps = {
    repo: new MemoryRepo(),
    discord: {
      exchangeCode: async () => null,
      me: async (t: string) => (t === 'T' ? { user_id: 'u1', username: 'gui', avatar: null } : null),
      guildIds: async () => ['laricos'],
    },
    env: { GUILD_ID: 'laricos' },
    now: () => clock,
    randomSeed: () => 99,
    ticketKey: await deriveTicketKey('k'),
  };
  const fetchFn = (async (url: string, init?: RequestInit) =>
    handle(new Request(`https://activity${String(url).replace('/.proxy', '')}`, init), deps)) as unknown as typeof fetch;
  const api = new ApiClient({ fetchFn, token: 'T', reauth: async () => 'T' });

  const { runId, seed } = await api.startRun();
  const g = createGame(seed);
  const presses: number[] = [];
  let hits = 0;
  while (!g.over) {
    const want = hits < 5 ? inZone(g.needle, g.zoneCentre, g.zoneWidth) : false;
    if (want) { presses.push(g.tick + 1); hits++; }
    step(g, want);
  }
  clock += Math.ceil(g.tick * DT * 1000);

  expect(await api.finishRun(runId, presses)).toEqual({ score: g.score, safes: g.safes, position: 1 });
  const lb = await api.leaderboard();
  expect(lb.top).toEqual([{ user_id: 'u1', username: 'gui', avatar: null, best: g.score }]);
  expect(lb.me).toEqual({ position: 1, best: g.score });
});
