import type { FinishResponse, Leaderboard, Services } from './services';

const BASE = '/.proxy/api';
const FINISH_ATTEMPTS = 3;
const RETRY_DELAY_MS = 600;

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string) { super(`${status} ${code}`); }
}

export type ApiOptions = {
  fetchFn?: typeof fetch;
  token: string;
  /** Refaz o login no Discord e devolve um access token novo. */
  reauth: () => Promise<string>;
  sleep?: (ms: number) => Promise<void>;
};

export class ApiClient implements Services {
  private token: string;
  private readonly fetchFn: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly opts: ApiOptions) {
    this.token = opts.token;
    this.fetchFn = opts.fetchFn ?? fetch.bind(globalThis);
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  private async send(method: string, path: string, body?: unknown): Promise<Response> {
    return this.fetchFn(`${BASE}${path}`, {
      method,
      headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  /** Uma requisição autenticada; em 401 refaz o login uma única vez. */
  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res = await this.send(method, path, body);
    if (res.status === 401) {
      this.token = await this.opts.reauth();
      res = await this.send(method, path, body);
    }
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new ApiError(res.status, data.error ?? 'http_error');
    }
    return (await res.json()) as T;
  }

  startRun(): Promise<{ runId: string; seed: number }> {
    return this.request('POST', '/runs');
  }

  /** Ticket de 60 s para abrir o WebSocket da sala da call. */
  async roomTicket(instanceId: string): Promise<string> {
    const r = await this.request<{ ticket: string }>('POST', '/room-ticket', { instanceId });
    return r.ticket;
  }

  leaderboard(): Promise<Leaderboard> {
    return this.request('GET', '/leaderboard');
  }

  /** Repete só em falha de rede; o servidor é idempotente para o mesmo payload. */
  async finishRun(runId: string, presses: number[]): Promise<FinishResponse> {
    const path = `/runs/${encodeURIComponent(runId)}/finish`;
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.request<FinishResponse>('POST', path, { presses });
      } catch (e) {
        if (e instanceof ApiError || attempt >= FINISH_ATTEMPTS) throw e;
        await this.sleep(RETRY_DELAY_MS * attempt);
      }
    }
  }
}
