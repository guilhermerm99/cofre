// Lógica pura da sala da call (sem APIs do Workers), testável em Node.
// Os números do placar vêm do cliente e servem só para exibição: nada aqui entra no ranking.

export type PlayerStatus = 'menu' | 'playing' | 'over';
export type RosterEntry = {
  uid: string; name: string; avatar: string | null;
  status: PlayerStatus; score: number; safes: number; lives: number;
};
export type ClientMsg = { type: 'state'; status: PlayerStatus; score: number; safes: number; lives: number };
export type ServerMsg = { type: 'roster'; players: RosterEntry[] };

const STATUSES: readonly PlayerStatus[] = ['menu', 'playing', 'over'];
const MAX_SCORE = 10_000_000;
const MAX_SAFES = 100_000;

const okInt = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;

export function sanitizeState(raw: unknown): ClientMsg | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  if (m.type !== 'state' || !STATUSES.includes(m.status as PlayerStatus)) return null;
  if (!okInt(m.score, MAX_SCORE) || !okInt(m.safes, MAX_SAFES) || !okInt(m.lives, 3)) return null;
  return { type: 'state', status: m.status as PlayerStatus, score: m.score, safes: m.safes, lives: m.lives };
}

/** Uma linha por pessoa (a conexão mais recente vence), ordenada por pontos e depois por nome. */
export function buildRoster(conns: { entry: RosterEntry; joinedAt: number }[]): RosterEntry[] {
  const latest = new Map<string, { entry: RosterEntry; joinedAt: number }>();
  for (const c of conns) {
    const cur = latest.get(c.entry.uid);
    if (!cur || c.joinedAt >= cur.joinedAt) latest.set(c.entry.uid, c);
  }
  return [...latest.values()]
    .map((c) => c.entry)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

/** Janela fixa de 1 s. Serializável para caber no attachment do WebSocket (sobrevive à hibernação). */
export class RateLimiter {
  constructor(private readonly perSecond: number, private windowStart = 0, private count = 0) {}

  allow(now: number): boolean {
    if (now - this.windowStart >= 1000) {
      this.windowStart = now;
      this.count = 0;
    }
    if (this.count >= this.perSecond) return false;
    this.count++;
    return true;
  }

  toJSON(): { perSecond: number; windowStart: number; count: number } {
    return { perSecond: this.perSecond, windowStart: this.windowStart, count: this.count };
  }

  static from(j: { perSecond: number; windowStart: number; count: number }): RateLimiter {
    return new RateLimiter(j.perSecond, j.windowStart, j.count);
  }
}
