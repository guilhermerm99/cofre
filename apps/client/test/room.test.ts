import { beforeEach, describe, expect, test } from 'vitest';
import { RoomClient, type RosterEntry } from '../src/room';

class FakeWS {
  static all: FakeWS[] = [];
  static OPEN = 1;
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) { FakeWS.all.push(this); }
  send(d: string) { this.sent.push(d); }
  close() { this.readyState = 3; this.onclose?.(); }
  open() { this.readyState = 1; this.onopen?.(); }
  drop() { this.readyState = 3; this.onclose?.(); }
}

let timers: { fn: () => void; ms: number }[];
let rosters: RosterEntry[][];
let ticketCalls: number;
let ticketFails: number;
const flush = () => new Promise((r) => setTimeout(r, 0));

function make() {
  return new RoomClient({
    getTicket: async () => { ticketCalls++; if (ticketFails > 0) { ticketFails--; throw new Error('rede'); } return `t${ticketCalls}`; },
    url: (t) => `wss://x/room?ticket=${t}`,
    WebSocketImpl: FakeWS as unknown as typeof WebSocket,
    setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimer: () => { timers.length = 0; },
    onRoster: (r) => rosters.push(r),
  });
}
const state = { type: 'state' as const, status: 'playing' as const, score: 10, safes: 0, lives: 3 };

beforeEach(() => { FakeWS.all = []; timers = []; rosters = []; ticketCalls = 0; ticketFails = 0; });

describe('RoomClient', () => {
  test('conecta com o ticket na URL e repassa o roster', async () => {
    const rc = make(); rc.start(); await flush();
    expect(FakeWS.all[0]!.url).toBe('wss://x/room?ticket=t1');
    FakeWS.all[0]!.open();
    FakeWS.all[0]!.onmessage!({ data: JSON.stringify({ type: 'roster', players: [{ uid: 'a' }] }) });
    expect(rosters.at(-1)).toEqual([{ uid: 'a' }]);
  });
  test('envia estado quando aberto; mensagem inválida do servidor é ignorada', async () => {
    const rc = make(); rc.start(); await flush();
    FakeWS.all[0]!.open();
    rc.send(state);
    expect(JSON.parse(FakeWS.all[0]!.sent[0]!)).toEqual(state);
    FakeWS.all[0]!.onmessage!({ data: 'lixo' });
    expect(rosters).toEqual([]);
  });
  test('queda limpa o placar, reconecta com backoff 1s, 2s e reenvia o último estado', async () => {
    const rc = make(); rc.start(); await flush();
    FakeWS.all[0]!.open(); rc.send(state);
    FakeWS.all[0]!.drop();
    expect(rosters.at(-1)).toEqual([]);
    expect(timers.at(-1)!.ms).toBe(1000);
    timers.at(-1)!.fn(); await flush();
    FakeWS.all[1]!.drop();
    expect(timers.at(-1)!.ms).toBe(2000);
    timers.at(-1)!.fn(); await flush();
    FakeWS.all[2]!.open();
    expect(JSON.parse(FakeWS.all[2]!.sent[0]!)).toEqual(state);
    FakeWS.all[2]!.drop();
    expect(timers.at(-1)!.ms).toBe(1000); // backoff zera depois de conectar
  });
  test('falha ao pedir ticket também entra no backoff', async () => {
    ticketFails = 1;
    const rc = make(); rc.start(); await flush();
    expect(FakeWS.all).toHaveLength(0);
    expect(timers.at(-1)!.ms).toBe(1000);
    timers.at(-1)!.fn(); await flush();
    expect(FakeWS.all).toHaveLength(1);
  });
  test('backoff tem teto de 10 s', async () => {
    ticketFails = 10;
    const rc = make(); rc.start(); await flush();
    const seen: number[] = [];
    for (let i = 0; i < 6; i++) { seen.push(timers.at(-1)!.ms); timers.at(-1)!.fn(); await flush(); }
    expect(seen).toEqual([1000, 2000, 4000, 8000, 10000, 10000]);
  });
  test('manda ping a cada 20 s enquanto conectado', async () => {
    const rc = make(); rc.start(); await flush();
    FakeWS.all[0]!.open();
    const ping = timers.find((t) => t.ms === 20_000)!;
    expect(ping).toBeTruthy();
    ping.fn();
    expect(FakeWS.all[0]!.sent).toContain('ping');
    expect(timers.filter((t) => t.ms === 20_000)).toHaveLength(2); // reagendou
    rc.stop();
  });

  test('stop cancela a reconexão', async () => {
    const rc = make(); rc.start(); await flush();
    FakeWS.all[0]!.open();
    rc.stop();
    expect(timers).toEqual([]);
    expect(FakeWS.all).toHaveLength(1);
  });
});
