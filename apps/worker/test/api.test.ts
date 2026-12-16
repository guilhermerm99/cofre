import { beforeEach, describe, expect, test } from 'vitest';
import { DT, createGame, inZone, step } from '@cofre/core';
import { handle, type Deps } from '../src/api';
import { MemoryRepo } from '../src/repo';
import { deriveTicketKey, verifyTicket } from '../src/ticket';
import type { DiscordClient, Player } from '../src/types';

const GUILD = 'g-laricos';
const users: Record<string, { player: Player; guilds: string[] }> = {
  tok_a: { player: { user_id: 'a', username: 'alice', avatar: null }, guilds: [GUILD, 'x'] },
  tok_b: { player: { user_id: 'b', username: 'bob', avatar: null }, guilds: [GUILD] },
  tok_out: { player: { user_id: 'o', username: 'outsider', avatar: null }, guilds: ['x'] },
};

class FakeDiscord implements DiscordClient {
  calls = 0;
  async exchangeCode(code: string) { return code === 'good' ? { access_token: 'tok_a' } : null; }
  async me(t: string) { this.calls++; return users[t]?.player ?? null; }
  async guildIds(t: string) { return users[t]?.guilds ?? null; }
}

/** Partida automática: acerta `hits` vezes e erra até acabar. */
function play(seed: number, hits: number) {
  const s = createGame(seed);
  const presses: number[] = [];
  let done = 0;
  while (!s.over) {
    const want = done < hits ? inZone(s.needle, s.zoneCentre, s.zoneWidth) : !inZone(s.needle, s.zoneCentre, s.zoneWidth);
    if (want) { presses.push(s.tick + 1); done++; }
    step(s, want);
  }
  return { presses, score: s.score, seconds: s.tick * DT };
}

let repo: MemoryRepo;
let discord: FakeDiscord;
let clock: number;
let deps: Deps;

beforeEach(async () => {
  repo = new MemoryRepo();
  discord = new FakeDiscord();
  clock = 1_000_000;
  deps = { repo, discord, env: { GUILD_ID: GUILD }, now: () => clock, randomSeed: () => 4242, ticketKey: await deriveTicketKey('k') };
});

const call = async (method: string, path: string, token?: string, body?: unknown) => {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await handle(new Request(`https://x${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), deps);
  return { status: res.status, json: (await res.json()) as any };
};

/** Abre run, avança o relógio pelo tempo da partida e finaliza. */
async function playAndFinish(token: string, hits: number) {
  const start = await call('POST', '/api/runs', token);
  const p = play(start.json.seed, hits);
  clock += Math.ceil(p.seconds * 1000);
  const fin = await call('POST', `/api/runs/${start.json.runId}/finish`, token, { presses: p.presses });
  return { start, p, fin };
}

describe('token', () => {
  test('troca code por access token', async () => {
    expect(await call('POST', '/api/token', undefined, { code: 'good' })).toEqual({ status: 200, json: { access_token: 'tok_a' } });
  });
  test('code inválido', async () => {
    expect((await call('POST', '/api/token', undefined, { code: 'bad' })).status).toBe(400);
    expect((await call('POST', '/api/token', undefined, {})).status).toBe(400);
  });
});

describe('autenticação', () => {
  test('sem token ou token inválido dá 401', async () => {
    expect((await call('POST', '/api/runs')).status).toBe(401);
    expect((await call('POST', '/api/runs', 'tok_zzz')).status).toBe(401);
  });
  test('fora do servidor dá 403', async () => {
    expect((await call('GET', '/api/leaderboard', 'tok_out')).status).toBe(403);
  });
  test('identidade fica em cache por 5 min', async () => {
    await call('GET', '/api/leaderboard', 'tok_a');
    await call('GET', '/api/leaderboard', 'tok_a');
    expect(discord.calls).toBe(1);
    clock += 5 * 60_000 + 1;
    await call('GET', '/api/leaderboard', 'tok_a');
    expect(discord.calls).toBe(2);
  });
});

describe('runs', () => {
  test('abre run com seed do servidor', async () => {
    const r = await call('POST', '/api/runs', 'tok_a');
    expect(r.status).toBe(200);
    expect(r.json.seed).toBe(4242);
    expect(typeof r.json.runId).toBe('string');
  });
  test('limite de 120 runs por hora', async () => {
    for (let i = 0; i < 120; i++) expect((await call('POST', '/api/runs', 'tok_a')).status).toBe(200);
    expect((await call('POST', '/api/runs', 'tok_a')).status).toBe(429);
    clock += 3_600_000 + 1;
    expect((await call('POST', '/api/runs', 'tok_a')).status).toBe(200);
  });
});

describe('Discord indisponível', () => {
  test('rate limit ou queda do Discord dá 503, não 401 (evita novo login à toa)', async () => {
    const { DiscordUnavailable } = await import('../src/discordHttp');
    deps.discord = { ...discord, me: async () => { throw new DiscordUnavailable(429); }, exchangeCode: discord.exchangeCode, guildIds: discord.guildIds } as never;
    const r = await call('POST', '/api/runs', 'tok_a');
    expect(r).toEqual({ status: 503, json: { error: 'discord_unavailable' } });
  });
});

describe('room-ticket', () => {
  test('sem token 401, fora do servidor 403', async () => {
    expect((await call('POST', '/api/room-ticket', undefined, { instanceId: 'i1' })).status).toBe(401);
    expect((await call('POST', '/api/room-ticket', 'tok_out', { instanceId: 'i1' })).status).toBe(403);
  });
  test('instanceId inválido dá 400', async () => {
    for (const body of [{}, { instanceId: '' }, { instanceId: 'x'.repeat(101) }, { instanceId: 5 }]) {
      expect((await call('POST', '/api/room-ticket', 'tok_a', body)).status).toBe(400);
    }
  });
  test('ok devolve ticket verificável com o jogador', async () => {
    const r = await call('POST', '/api/room-ticket', 'tok_a', { instanceId: 'i1' });
    expect(r.status).toBe(200);
    const c = await verifyTicket(deps.ticketKey, r.json.ticket, 'i1', clock);
    expect(c).toMatchObject({ uid: 'a', name: 'alice', room: 'i1' });
  });
});

describe('aviso de recorde', () => {
  test('partida que passa o topo chama announce uma vez', async () => {
    const msgs: unknown[] = [];
    deps.announce = (m) => msgs.push(m);
    await playAndFinish('tok_a', 2);
    expect(msgs).toHaveLength(1); // inaugura
    const best = await playAndFinish('tok_b', 8);
    expect(best.fin.status).toBe(200);
    expect(msgs).toHaveLength(2);
    expect((msgs[1] as { content: string }).content).toContain('<@b>');
    expect((msgs[1] as { content: string }).content).toContain('<@a> perdeu o posto');
  });
  test('abaixo do topo, reenvio idempotente e partida rejeitada não anunciam', async () => {
    const msgs: unknown[] = [];
    deps.announce = (m) => msgs.push(m);
    const top = await playAndFinish('tok_a', 8);
    expect(msgs).toHaveLength(1);
    await playAndFinish('tok_b', 1);
    await call('POST', `/api/runs/${top.start.json.runId}/finish`, 'tok_a', { presses: top.p.presses });
    const start = await call('POST', '/api/runs', 'tok_b');
    const p = play(start.json.seed, 12);
    clock += 500; // rápido demais: rejeitada
    await call('POST', `/api/runs/${start.json.runId}/finish`, 'tok_b', { presses: p.presses });
    expect(msgs).toHaveLength(1);
  });
});

describe('finish', () => {
  test('partida válida entra no ranking', async () => {
    const { p, fin } = await playAndFinish('tok_a', 6);
    expect(fin.status).toBe(200);
    expect(fin.json).toEqual({ score: p.score, safes: 1, position: 1 });
    const lb = await call('GET', '/api/leaderboard', 'tok_a');
    expect(lb.json).toEqual({ top: [{ user_id: 'a', username: 'alice', avatar: null, best: p.score }], me: { position: 1, best: p.score } });
  });
  test('reenvio idêntico devolve o mesmo resultado', async () => {
    const { start, p, fin } = await playAndFinish('tok_a', 3);
    const again = await call('POST', `/api/runs/${start.json.runId}/finish`, 'tok_a', { presses: p.presses });
    expect(again).toEqual(fin);
    expect((await call('GET', '/api/leaderboard', 'tok_a')).json.top).toHaveLength(1);
  });
  test('reenvio diferente dá 409', async () => {
    const { start, p } = await playAndFinish('tok_a', 3);
    const r = await call('POST', `/api/runs/${start.json.runId}/finish`, 'tok_a', { presses: p.presses.slice(1) });
    expect(r.status).toBe(409);
  });
  test('run inexistente dá 404', async () => {
    expect((await call('POST', '/api/runs/nope/finish', 'tok_a', { presses: [] })).status).toBe(404);
  });
  test('run de outro usuário dá 403', async () => {
    const start = await call('POST', '/api/runs', 'tok_a');
    expect((await call('POST', `/api/runs/${start.json.runId}/finish`, 'tok_b', { presses: [] })).status).toBe(403);
  });
  test('run abandonada dá 409', async () => {
    const first = await call('POST', '/api/runs', 'tok_a');
    await call('POST', '/api/runs', 'tok_a');
    expect((await call('POST', `/api/runs/${first.json.runId}/finish`, 'tok_a', { presses: [] })).status).toBe(409);
  });
  test('duração impossível é rejeitada', async () => {
    const start = await call('POST', '/api/runs', 'tok_a');
    const p = play(start.json.seed, 10);
    expect(p.seconds).toBeGreaterThan(5);
    clock += 1000;
    const r = await call('POST', `/api/runs/${start.json.runId}/finish`, 'tok_a', { presses: p.presses });
    expect(r).toEqual({ status: 422, json: { error: 'too_fast' } });
    expect((await call('GET', '/api/leaderboard', 'tok_a')).json.top).toEqual([]);
  });
  test('cliques inválidos são rejeitados', async () => {
    const start = await call('POST', '/api/runs', 'tok_a');
    const r = await call('POST', `/api/runs/${start.json.runId}/finish`, 'tok_a', { presses: [10, 5] });
    expect(r).toEqual({ status: 422, json: { error: 'bad_ticks' } });
  });
  test('payload malformado dá 400', async () => {
    const start = await call('POST', '/api/runs', 'tok_a');
    for (const body of [{}, { presses: 'x' }, { presses: [1.5] }, { presses: Array(200_001).fill(1) }]) {
      expect((await call('POST', `/api/runs/${start.json.runId}/finish`, 'tok_a', body)).status).toBe(400);
    }
  });
  test('run abandonada durante a validação não volta a ser done', async () => {
    const start = await call('POST', '/api/runs', 'tok_a');
    const p = play(start.json.seed, 3);
    clock += Math.ceil(p.seconds * 1000);
    // simula um POST /runs concorrente chegando entre a leitura e a gravação do finish
    const realGet = repo.getRun.bind(repo);
    let raced = false;
    repo.getRun = async (id) => {
      const r = await realGet(id);
      if (!raced) { raced = true; await repo.openRun('a', 1, clock); }
      return r;
    };
    const r = await call('POST', `/api/runs/${start.json.runId}/finish`, 'tok_a', { presses: p.presses });
    expect(r.status).toBe(409);
    expect((await realGet(start.json.runId))!.status).toBe('abandoned');
  });
  test('ranking mostra o melhor de cada um', async () => {
    await playAndFinish('tok_a', 2);
    const best = await playAndFinish('tok_a', 8);
    const b = await playAndFinish('tok_b', 1);
    const lb = await call('GET', '/api/leaderboard', 'tok_b');
    expect(lb.json.top.map((e: any) => [e.user_id, e.best])).toEqual([['a', best.p.score], ['b', b.p.score]]);
    expect(lb.json.me).toEqual({ position: 2, best: b.p.score });
  });
});

test('rota desconhecida dá 404', async () => {
  expect((await call('GET', '/api/nada', 'tok_a')).status).toBe(404);
});
