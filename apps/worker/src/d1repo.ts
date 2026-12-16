import type { D1Database } from '@cloudflare/workers-types';
import type { Entry, FinishResult, Player, Repo, Run } from './types';

const BEST_SQL = `
  SELECT p.user_id, p.username, p.avatar, MAX(r.score) AS best
  FROM runs r JOIN players p ON p.user_id = r.user_id
  WHERE r.status = 'done'
  GROUP BY p.user_id`;

export class D1Repo implements Repo {
  constructor(private readonly db: D1Database) {}

  async upsertPlayer(p: Player, now: number): Promise<void> {
    await this.db
      .prepare(`INSERT INTO players (user_id, username, avatar, updated_at) VALUES (?1, ?2, ?3, ?4)
                ON CONFLICT(user_id) DO UPDATE SET username = ?2, avatar = ?3, updated_at = ?4`)
      .bind(p.user_id, p.username, p.avatar, now)
      .run();
  }

  async openRun(userId: string, seed: number, now: number): Promise<Run> {
    const run: Run = {
      id: crypto.randomUUID(), user_id: userId, seed, started_at: now,
      finished_at: null, score: null, safes: null, status: 'open', presses_hash: null,
    };
    await this.db.batch([
      this.db.prepare(`UPDATE runs SET status = 'abandoned' WHERE user_id = ?1 AND status = 'open'`).bind(userId),
      this.db
        .prepare(`INSERT INTO runs (id, user_id, seed, started_at, status) VALUES (?1, ?2, ?3, ?4, 'open')`)
        .bind(run.id, userId, seed, now),
    ]);
    return run;
  }

  async getRun(id: string): Promise<Run | null> {
    return (await this.db.prepare(`SELECT * FROM runs WHERE id = ?1`).bind(id).first<Run>()) ?? null;
  }

  async finishRun(id: string, r: FinishResult, now: number): Promise<boolean> {
    const res = await this.db
      .prepare(`UPDATE runs SET score = ?2, safes = ?3, status = ?4, presses_hash = ?5, finished_at = ?6
                WHERE id = ?1 AND status = 'open'`)
      .bind(id, r.score, r.safes, r.status, r.presses_hash, now)
      .run();
    return res.meta.changes > 0;
  }

  async countRunsSince(userId: string, since: number): Promise<number> {
    const row = await this.db
      .prepare(`SELECT COUNT(*) AS n FROM runs WHERE user_id = ?1 AND started_at >= ?2`)
      .bind(userId, since)
      .first<{ n: number }>();
    return row?.n ?? 0;
  }

  async leaderboard(limit: number): Promise<Entry[]> {
    const { results } = await this.db.prepare(`${BEST_SQL} ORDER BY best DESC, p.user_id LIMIT ?1`).bind(limit).all<Entry>();
    return results;
  }

  async rankOf(userId: string): Promise<{ position: number | null; best: number | null }> {
    const row = await this.db
      .prepare(`WITH b AS (${BEST_SQL})
                SELECT best, (SELECT COUNT(*) FROM b o WHERE o.best > me.best) + 1 AS position
                FROM b me WHERE me.user_id = ?1`)
      .bind(userId)
      .first<{ best: number; position: number }>();
    return row ? { position: row.position, best: row.best } : { position: null, best: null };
  }
}
