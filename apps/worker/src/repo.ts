import type { Entry, FinishResult, Player, Repo, Run } from './types';

/** Implementação em memória, usada em testes e no modo dev. */
export class MemoryRepo implements Repo {
  private players = new Map<string, Player>();
  private runs = new Map<string, Run>();

  async upsertPlayer(p: Player): Promise<void> {
    this.players.set(p.user_id, { ...p });
  }

  async openRun(userId: string, seed: number, now: number): Promise<Run> {
    for (const r of this.runs.values()) if (r.user_id === userId && r.status === 'open') r.status = 'abandoned';
    const run: Run = {
      id: crypto.randomUUID(), user_id: userId, seed, started_at: now,
      finished_at: null, score: null, safes: null, status: 'open', presses_hash: null,
    };
    this.runs.set(run.id, run);
    return { ...run };
  }

  async getRun(id: string): Promise<Run | null> {
    const r = this.runs.get(id);
    return r ? { ...r } : null;
  }

  async finishRun(id: string, result: FinishResult, now: number): Promise<boolean> {
    const r = this.runs.get(id);
    if (!r || r.status !== 'open') return false;
    Object.assign(r, result, { finished_at: now });
    return true;
  }

  async countRunsSince(userId: string, since: number): Promise<number> {
    let n = 0;
    for (const r of this.runs.values()) if (r.user_id === userId && r.started_at >= since) n++;
    return n;
  }

  private bests(): Entry[] {
    const best = new Map<string, number>();
    for (const r of this.runs.values()) {
      if (r.status !== 'done' || r.score === null) continue;
      best.set(r.user_id, Math.max(best.get(r.user_id) ?? -Infinity, r.score));
    }
    return [...best.entries()]
      .map(([id, b]) => ({ ...(this.players.get(id) ?? { user_id: id, username: id, avatar: null }), best: b }))
      .sort((x, y) => y.best - x.best || x.user_id.localeCompare(y.user_id));
  }

  async leaderboard(limit: number): Promise<Entry[]> {
    return this.bests().slice(0, limit);
  }

  async rankOf(userId: string): Promise<{ position: number | null; best: number | null }> {
    const all = this.bests();
    const me = all.find((e) => e.user_id === userId);
    if (!me) return { position: null, best: null };
    return { position: 1 + all.filter((e) => e.best > me.best).length, best: me.best };
  }
}
