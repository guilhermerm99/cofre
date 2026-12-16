import { beforeAll, describe, expect, test } from 'vitest';
import { deriveTicketKey, signTicket, verifyTicket, type TicketClaims } from '../src/ticket';

let key: CryptoKey;
beforeAll(async () => { key = await deriveTicketKey('segredo-de-teste'); });
const claims: TicketClaims = { uid: 'u1', name: 'Gui', avatar: null, room: 'i-123', exp: 1_000_060 };

describe('ticket da sala', () => {
  test('ida e volta', async () => {
    const t = await signTicket(key, claims);
    expect(await verifyTicket(key, t, 'i-123', 1_000_000)).toEqual(claims);
  });
  test('vencido', async () => {
    expect(await verifyTicket(key, await signTicket(key, claims), 'i-123', 1_000_061)).toBeNull();
  });
  test('outra sala', async () => {
    expect(await verifyTicket(key, await signTicket(key, claims), 'i-999', 1_000_000)).toBeNull();
  });
  test('payload adulterado ou assinatura truncada', async () => {
    const t = await signTicket(key, claims);
    const [p, sig] = t.split('.');
    const forged = btoa(JSON.stringify({ ...claims, uid: 'hacker' })).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    expect(await verifyTicket(key, `${forged}.${sig}`, 'i-123', 1_000_000)).toBeNull();
    expect(await verifyTicket(key, `${p}.${sig!.slice(0, 10)}`, 'i-123', 1_000_000)).toBeNull();
  });
  test('chave diferente não valida', async () => {
    const other = await deriveTicketKey('outro');
    expect(await verifyTicket(other, await signTicket(key, claims), 'i-123', 1_000_000)).toBeNull();
  });
  test('lixo não lança', async () => {
    for (const t of ['x', '', 'a.b.c', '!!!.###']) expect(await verifyTicket(key, t, 'i-123', 1_000_000)).toBeNull();
  });
});
