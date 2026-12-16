import { DurableObject } from 'cloudflare:workers';
import { RateLimiter, buildRoster, sanitizeState, type RosterEntry, type ServerMsg } from './roomState';
import type { TicketClaims } from './ticket';

const MSGS_PER_SECOND = 20;

type Attachment = { entry: RosterEntry; joinedAt: number; rl: ReturnType<RateLimiter['toJSON']> };

/**
 * Sala de uma sessão de Activity (um por instanceId). Usa a API de WebSocket Hibernation: o estado
 * de cada jogador vive no attachment da própria conexão, então o roster é reconstruído de
 * ctx.getWebSockets() e sobrevive à hibernação sem armazenamento.
 */
export class Room extends DurableObject {
  override async fetch(req: Request): Promise<Response> {
    const claims = JSON.parse(req.headers.get('x-cofre-claims') ?? 'null') as TicketClaims | null;
    if (!claims || req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('bad request', { status: 400 });

    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    const att: Attachment = {
      entry: { uid: claims.uid, name: claims.name, avatar: claims.avatar, status: 'menu', score: 0, safes: 0, lives: 3 },
      joinedAt: Date.now(),
      rl: new RateLimiter(MSGS_PER_SECOND).toJSON(),
    };
    server.serializeAttachment(att);
    this.broadcast();
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const att = ws.deserializeAttachment() as Attachment | null;
    if (!att || typeof data !== 'string' || data.length > 512) return;
    const rl = RateLimiter.from(att.rl);
    const allowed = rl.allow(Date.now());
    att.rl = rl.toJSON();
    if (!allowed) { ws.serializeAttachment(att); return; }
    let parsed: unknown;
    try { parsed = JSON.parse(data); } catch { ws.serializeAttachment(att); return; }
    const msg = sanitizeState(parsed);
    if (msg) att.entry = { ...att.entry, status: msg.status, score: msg.score, safes: msg.safes, lives: msg.lives };
    ws.serializeAttachment(att);
    if (msg) this.broadcast();
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    this.broadcast(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    this.broadcast(ws);
  }

  /** Envia o roster a todos, ignorando a conexão que está saindo. */
  private broadcast(leaving?: WebSocket): void {
    const sockets = this.ctx.getWebSockets().filter((w) => w !== leaving && w.readyState === WebSocket.OPEN);
    const conns = sockets
      .map((w) => w.deserializeAttachment() as Attachment | null)
      .filter((a): a is Attachment => !!a)
      .map((a) => ({ entry: a.entry, joinedAt: a.joinedAt }));
    const payload = JSON.stringify({ type: 'roster', players: buildRoster(conns) } satisfies ServerMsg);
    for (const w of sockets) {
      try { w.send(payload); } catch { /* conexão fechando; o close dela fará novo broadcast */ }
    }
  }
}
