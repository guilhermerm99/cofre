import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { build } from 'esbuild';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { deriveTicketKey, signTicket } from '../src/ticket';

const SECRET = 'segredo-e2e';
let mf: Miniflare;
let key: CryptoKey;

beforeAll(async () => {
  const out = await build({
    entryPoints: [join(dirname(fileURLToPath(import.meta.url)), '../src/index.ts')],
    bundle: true, format: 'esm', platform: 'neutral', write: false, target: 'es2022',
    mainFields: ['module', 'main'], external: ['cloudflare:*'],
  });
  mf = new Miniflare({
    modules: true,
    script: out.outputFiles[0]!.text,
    compatibilityDate: '2026-08-01',
    d1Databases: ['DB'],
    durableObjects: { ROOM: { className: 'Room', useSQLite: true } },
    bindings: { DISCORD_CLIENT_ID: 'c', DISCORD_CLIENT_SECRET: SECRET, GUILD_ID: 'g' },
  });
  key = await deriveTicketKey(SECRET);
}, 30_000);
afterAll(async () => { await mf?.dispose(); });

type Msg = { type: string; players: { uid: string; status: string; score: number }[] };

async function connect(uid: string, room = 'call-1') {
  const ticket = await signTicket(key, { uid, name: uid, avatar: null, room, exp: Date.now() + 60_000 });
  const res = await mf.dispatchFetch(`http://x/api/room/${room}/ws?ticket=${encodeURIComponent(ticket)}`, { headers: { Upgrade: 'websocket' } });
  const ws = res.webSocket;
  if (!ws) throw new Error(`sem websocket: ${res.status}`);
  ws.accept();
  const inbox: Msg[] = [];
  const waiters: ((m: Msg) => void)[] = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data)) as Msg;
    const w = waiters.shift();
    if (w) w(m); else inbox.push(m);
  });
  const next = () => new Promise<Msg>((r) => { const m = inbox.shift(); if (m) r(m); else waiters.push(r); });
  /** Espera até um roster que satisfaça a condição. */
  const until = async (pred: (m: Msg) => boolean) => { for (;;) { const m = await next(); if (pred(m)) return m; } };
  return { ws, until };
}

describe('sala (Durable Object)', () => {
  test('estado de um chega ao outro; ao sair, some do roster', async () => {
    const a = await connect('a');
    const b = await connect('b');
    a.ws.send(JSON.stringify({ type: 'state', status: 'playing', score: 120, safes: 1, lives: 2 }));
    const seen = await b.until((m) => m.players.some((p) => p.uid === 'a' && p.status === 'playing' && p.score === 120));
    expect(seen.players.map((p) => p.uid)).toEqual(['a', 'b']);
    a.ws.close(1000, 'bye');
    const after = await b.until((m) => !m.players.some((p) => p.uid === 'a'));
    expect(after.players.map((p) => p.uid)).toEqual(['b']);
    b.ws.close(1000, 'bye');
  });

  test('ticket inválido ou de outra sala dá 401 sem abrir websocket', async () => {
    const good = await signTicket(key, { uid: 'a', name: 'a', avatar: null, room: 'call-1', exp: Date.now() + 60_000 });
    for (const url of [`http://x/api/room/call-1/ws?ticket=lixo`, `http://x/api/room/call-2/ws?ticket=${encodeURIComponent(good)}`, `http://x/api/room/call-1/ws`]) {
      const res = await mf.dispatchFetch(url, { headers: { Upgrade: 'websocket' } });
      expect(res.status).toBe(401);
      expect(res.webSocket).toBeFalsy();
    }
  });
});
