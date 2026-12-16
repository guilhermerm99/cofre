import type { DiscordClient, Player } from './types';

const API = 'https://discord.com/api/v10';

/** Discord fora do ar ou limitando requisições (429/5xx/rede): não é problema do token do jogador. */
export class DiscordUnavailable extends Error {
  constructor(readonly status: number) { super(`discord indisponível (${status})`); }
}

export class DiscordHttp implements DiscordClient {
  constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
    // Chamado via arrow: no Workers, `fetch` guardado como propriedade e chamado como método lança
    // "Illegal invocation" por causa do `this`.
    private readonly fetchFn: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  private async getJson<T>(url: string, init?: RequestInit): Promise<T | null> {
    const path = new URL(url).pathname;
    try {
      const res = await this.fetchFn(url, init);
      if (!res.ok) {
        // Só status e corpo de erro do Discord (ex.: {"error":"invalid_client"}); nunca tokens ou segredos.
        const body = (await res.text().catch(() => '')).slice(0, 300);
        console.warn(`discord ${path} respondeu ${res.status}: ${body}`);
        if (res.status === 429 || res.status >= 500) throw new DiscordUnavailable(res.status);
        return null;
      }
      return (await res.json()) as T;
    } catch (e) {
      if (e instanceof DiscordUnavailable) throw e;
      console.warn(`discord ${path} falhou: ${String(e)}`);
      throw new DiscordUnavailable(0);
    }
  }

  async exchangeCode(code: string): Promise<{ access_token: string } | null> {
    const body = new URLSearchParams({
      client_id: this.clientId,
      client_secret: this.clientSecret,
      grant_type: 'authorization_code',
      code,
    });
    const r = await this.getJson<{ access_token?: string }>(`${API}/oauth2/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    return r?.access_token ? { access_token: r.access_token } : null;
  }

  async me(token: string): Promise<Player | null> {
    const u = await this.getJson<{ id: string; username: string; global_name?: string | null; avatar: string | null }>(
      `${API}/users/@me`, { headers: { authorization: `Bearer ${token}` } });
    return u ? { user_id: u.id, username: u.global_name || u.username, avatar: u.avatar } : null;
  }

  async guildIds(token: string): Promise<string[] | null> {
    const g = await this.getJson<{ id: string }[]>(`${API}/users/@me/guilds`, { headers: { authorization: `Bearer ${token}` } });
    return g ? g.map((x) => x.id) : null;
  }
}
