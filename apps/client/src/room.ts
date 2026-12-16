// Conexão com a sala da call (Durable Object). Os tipos espelham apps/worker/src/roomState.ts.

export type PlayerStatus = 'menu' | 'playing' | 'over';
export type RosterEntry = {
  uid: string; name: string; avatar: string | null;
  status: PlayerStatus; score: number; safes: number; lives: number;
};
export type ClientMsg = { type: 'state'; status: PlayerStatus; score: number; safes: number; lives: number };

const BACKOFF_BASE_MS = 1000;
const BACKOFF_MAX_MS = 10_000;
/** Sinal de vida para a sala tirar do placar quem caiu sem fechar a conexão. */
const PING_EVERY_MS = 20_000;

export type RoomOptions = {
  getTicket(): Promise<string>;
  url(ticket: string): string;
  onRoster(players: RosterEntry[]): void;
  WebSocketImpl?: typeof WebSocket;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
};

/**
 * Mantém um WebSocket com a sala, reconectando com backoff (1, 2, 4, 8 s, até 10 s) e um ticket novo
 * a cada tentativa. Sem conexão, o placar fica vazio e o jogo segue normalmente.
 */
export class RoomClient {
  private ws: WebSocket | null = null;
  private last: ClientMsg | null = null;
  private attempt = 0;
  private timer: unknown = null;
  private pingTimer: unknown = null;
  private stopped = false;
  private readonly WS: typeof WebSocket;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (h: unknown) => void;

  constructor(private readonly opts: RoomOptions) {
    this.WS = opts.WebSocketImpl ?? WebSocket;
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  }

  start(): void {
    this.stopped = false;
    void this.connect();
  }

  send(state: ClientMsg): void {
    this.last = state;
    if (this.ws && this.ws.readyState === this.WS.OPEN) this.ws.send(JSON.stringify(state));
  }

  stop(): void {
    this.stopped = true;
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = null;
    this.stopPing();
    const ws = this.ws;
    this.ws = null;
    if (ws) { ws.onclose = null; ws.close(); }
  }

  private async connect(): Promise<void> {
    if (this.stopped) return;
    let ticket: string;
    try {
      ticket = await this.opts.getTicket();
    } catch {
      this.scheduleReconnect();
      return;
    }
    if (this.stopped) return;
    const ws = new this.WS(this.opts.url(ticket));
    this.ws = ws;
    ws.onopen = () => {
      this.attempt = 0;
      if (this.last) ws.send(JSON.stringify(this.last));
      this.schedulePing(ws);
    };
    ws.onmessage = (e: MessageEvent | { data: string }) => {
      try {
        const msg = JSON.parse(String(e.data)) as { type?: string; players?: RosterEntry[] };
        if (msg.type === 'roster' && Array.isArray(msg.players)) this.opts.onRoster(msg.players);
      } catch { /* mensagem inválida: ignora */ }
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.stopPing();
      this.opts.onRoster([]);
      this.scheduleReconnect();
    };
    ws.onerror = () => { /* o close vem em seguida e cuida da reconexão */ };
  }

  private schedulePing(ws: WebSocket): void {
    this.pingTimer = this.setTimer(() => {
      if (this.ws !== ws || ws.readyState !== this.WS.OPEN) return;
      ws.send('ping');
      this.schedulePing(ws);
    }, PING_EVERY_MS);
  }

  private stopPing(): void {
    if (this.pingTimer !== null) this.clearTimer(this.pingTimer);
    this.pingTimer = null;
  }

  private scheduleReconnect(): void {
    if (this.stopped) return;
    const ms = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** this.attempt);
    this.attempt++;
    this.timer = this.setTimer(() => { this.timer = null; void this.connect(); }, ms);
  }
}
