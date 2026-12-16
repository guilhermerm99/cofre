import { describe, expect, test } from 'vitest';
import { DiscordHttp } from '../src/discordHttp';

type Call = { url: string; init: RequestInit | undefined };
function fakeFetch(responses: Record<string, Response>) {
  const calls: Call[] = [];
  const fn = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const key = Object.keys(responses).find((k) => url.endsWith(k));
    return key ? responses[key]!.clone() : new Response('nf', { status: 404 });
  }) as unknown as typeof fetch;
  return { fn, calls };
}
const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });

describe('DiscordHttp', () => {
  test('troca de code envia form com credenciais', async () => {
    const f = fakeFetch({ '/oauth2/token': ok({ access_token: 'T', token_type: 'Bearer' }) });
    const d = new DiscordHttp('cid', 'secret', f.fn);
    expect(await d.exchangeCode('abc')).toEqual({ access_token: 'T' });
    const body = new URLSearchParams(String(f.calls[0]!.init!.body));
    expect(Object.fromEntries(body)).toEqual({ client_id: 'cid', client_secret: 'secret', grant_type: 'authorization_code', code: 'abc' });
  });
  test('me mapeia usuário, preferindo global_name', async () => {
    const f = fakeFetch({ '/users/@me': ok({ id: '1', username: 'u', global_name: 'Gui', avatar: 'av' }) });
    expect(await new DiscordHttp('c', 's', f.fn).me('T')).toEqual({ user_id: '1', username: 'Gui', avatar: 'av' });
    expect(f.calls[0]!.init!.headers).toEqual({ authorization: 'Bearer T' });
  });
  test('guildIds devolve ids', async () => {
    const f = fakeFetch({ '/users/@me/guilds': ok([{ id: 'g1' }, { id: 'g2' }]) });
    expect(await new DiscordHttp('c', 's', f.fn).guildIds('T')).toEqual(['g1', 'g2']);
  });
  test('429 e 5xx lançam DiscordUnavailable; 401 vira null', async () => {
    const { DiscordUnavailable } = await import('../src/discordHttp');
    for (const status of [429, 500, 502]) {
      const f = fakeFetch({ '/users/@me': new Response('{}', { status }) });
      await expect(new DiscordHttp('c', 's', f.fn).me('x')).rejects.toBeInstanceOf(DiscordUnavailable);
    }
    const f = fakeFetch({ '/users/@me': new Response('{}', { status: 401 }) });
    expect(await new DiscordHttp('c', 's', f.fn).me('x')).toBeNull();
  });
  test('respostas não-2xx viram null', async () => {
    const f = fakeFetch({ '/oauth2/token': new Response('{}', { status: 400 }), '/users/@me': new Response('{}', { status: 401 }), '/users/@me/guilds': new Response('{}', { status: 401 }) });
    const d = new DiscordHttp('c', 's', f.fn);
    expect(await d.exchangeCode('x')).toBeNull();
    expect(await d.me('x')).toBeNull();
    expect(await d.guildIds('x')).toBeNull();
  });
});

test('sem fetch injetado, chama o fetch global sem vínculo de this (exigência do runtime Workers)', async () => {
  const original = globalThis.fetch;
  // Simula o fetch do Workers: lança "Illegal invocation" se chamado com outro `this`.
  globalThis.fetch = function (this: unknown, ..._args: unknown[]) {
    if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
    return Promise.resolve(new Response(JSON.stringify({ access_token: 'T' }), { status: 200 }));
  } as typeof fetch;
  try {
    expect(await new DiscordHttp('c', 's').exchangeCode('x')).toEqual({ access_token: 'T' });
  } finally {
    globalThis.fetch = original;
  }
});
