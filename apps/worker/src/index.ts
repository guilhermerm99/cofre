import type { D1Database, DurableObjectNamespace, ExecutionContext, Fetcher } from '@cloudflare/workers-types';
import { handle } from './api';
import type { RecordMessage } from './records';
import { deriveTicketKey, verifyTicket } from './ticket';
export { Room } from './roomDO';
import { D1Repo } from './d1repo';
import { DiscordHttp } from './discordHttp';

export type Env = {
  DB: D1Database;
  ASSETS: Fetcher;
  DISCORD_CLIENT_ID: string;
  DISCORD_CLIENT_SECRET: string;
  GUILD_ID: string;
  RECORD_WEBHOOK_URL?: string;
  ROOM: DurableObjectNamespace;
};

let discord: DiscordHttp | null = null;
let ticketKey: Promise<CryptoKey> | null = null;

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req as never) as unknown as Response;
    // Instância reaproveitada no isolate para o cache de identidade da API funcionar entre requests.
    discord ??= new DiscordHttp(env.DISCORD_CLIENT_ID, env.DISCORD_CLIENT_SECRET);
    ticketKey ??= deriveTicketKey(env.DISCORD_CLIENT_SECRET);

    // WebSocket da sala: o ticket é validado aqui, antes de chegar ao Durable Object.
    const room = /^\/api\/room\/([^/]{1,100})\/ws$/.exec(url.pathname);
    if (room) {
      const roomId = decodeURIComponent(room[1]!);
      const claims = await verifyTicket(await ticketKey, url.searchParams.get('ticket') ?? '', roomId, Date.now());
      if (!claims) return new Response(JSON.stringify({ error: 'bad_ticket' }), { status: 401 });
      if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('expected websocket', { status: 426 });
      const headers = new Headers(req.headers);
      headers.set('x-cofre-claims', JSON.stringify(claims));
      const stub = env.ROOM.get(env.ROOM.idFromName(roomId));
      return stub.fetch(new Request(req.url, { headers }) as never) as unknown as Response;
    }
    return handle(req, {
      ticketKey: await ticketKey,
      repo: new D1Repo(env.DB),
      discord,
      env: { GUILD_ID: env.GUILD_ID },
      now: () => Date.now(),
      randomSeed: () => crypto.getRandomValues(new Uint32Array(1))[0]!,
      announce: env.RECORD_WEBHOOK_URL ? (msg) => ctx.waitUntil(postWebhook(env.RECORD_WEBHOOK_URL!, msg)) : undefined,
    });
  },
};

/** Envia ao webhook do canal; falha só gera log e nunca afeta a partida. */
async function postWebhook(url: string, msg: RecordMessage): Promise<void> {
  try {
    const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}wait=true`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(msg) });
    // Status e canal de destino ajudam a diagnosticar webhook errado sem expor a URL (que é secreta).
    if (!res.ok) console.warn(`webhook de recorde respondeu ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
    else console.log(`webhook de recorde enviado (${res.status})`);
  } catch (e) {
    console.warn(`webhook de recorde falhou: ${String(e)}`);
  }
}
