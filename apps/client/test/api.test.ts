import { describe, expect, test } from 'vitest';
import { ApiClient, ApiError } from '../src/api';

type Reply = { status: number; body?: unknown } | 'network';

function harness(replies: Reply[]) {
  const seen: { url: string; auth: string | null; body: string | null }[] = [];
  const fetchFn = (async (url: string, init: RequestInit = {}) => {
    const h = new Headers(init.headers);
    seen.push({ url, auth: h.get('authorization'), body: (init.body as string) ?? null });
    const r = replies.shift();
    if (!r || r === 'network') throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status });
  }) as unknown as typeof fetch;
  let reauths = 0;
  const api = new ApiClient({
    fetchFn,
    token: 'old',
    reauth: async () => { reauths++; return 'new'; },
    sleep: async () => {},
  });
  return { api, seen, reauths: () => reauths };
}

describe('ApiClient', () => {
  test('usa /.proxy/api e bearer', async () => {
    const h = harness([{ status: 200, body: { runId: 'r', seed: 1 } }]);
    expect(await h.api.startRun()).toEqual({ runId: 'r', seed: 1 });
    expect(h.seen[0]).toMatchObject({ url: '/.proxy/api/runs', auth: 'Bearer old' });
  });
  test('401 reautentica uma vez e repete com o token novo', async () => {
    const h = harness([{ status: 401 }, { status: 200, body: { top: [], me: { position: null, best: null } } }]);
    await h.api.leaderboard();
    expect(h.reauths()).toBe(1);
    expect(h.seen[1]!.auth).toBe('Bearer new');
  });
  test('401 duas vezes desiste com ApiError', async () => {
    const h = harness([{ status: 401 }, { status: 401 }]);
    await expect(h.api.leaderboard()).rejects.toMatchObject({ status: 401 });
    expect(h.reauths()).toBe(1);
  });
  test('erro HTTP vira ApiError com código', async () => {
    const h = harness([{ status: 429, body: { error: 'too_many_runs' } }]);
    const err = await h.api.startRun().catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 429, code: 'too_many_runs' });
  });
  test('finish repete em falha de rede com o mesmo payload, até 3 tentativas', async () => {
    const h = harness(['network', 'network', { status: 200, body: { score: 5, safes: 0, position: 2 } }]);
    expect(await h.api.finishRun('abc', [3, 9])).toEqual({ score: 5, safes: 0, position: 2 });
    expect(h.seen.map((s) => s.body)).toEqual(Array(3).fill(JSON.stringify({ presses: [3, 9] })));
    expect(h.seen[0]!.url).toBe('/.proxy/api/runs/abc/finish');
  });
  test('finish desiste após 3 falhas de rede', async () => {
    const h = harness(['network', 'network', 'network', { status: 200 }]);
    await expect(h.api.finishRun('abc', [])).rejects.toBeInstanceOf(TypeError);
    expect(h.seen).toHaveLength(3);
  });
  test('finish não repete erro HTTP 422', async () => {
    const h = harness([{ status: 422, body: { error: 'too_fast' } }]);
    await expect(h.api.finishRun('abc', [])).rejects.toMatchObject({ status: 422 });
    expect(h.seen).toHaveLength(1);
  });
});
