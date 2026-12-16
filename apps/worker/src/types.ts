export type Player = { user_id: string; username: string; avatar: string | null };

export type RunStatus = 'open' | 'done' | 'rejected' | 'abandoned';

export type Run = {
  id: string;
  user_id: string;
  seed: number;
  started_at: number;
  finished_at: number | null;
  score: number | null;
  safes: number | null;
  status: RunStatus;
  presses_hash: string | null;
};

export type Entry = Player & { best: number };

export type FinishResult = { score: number | null; safes: number | null; status: 'done' | 'rejected'; presses_hash: string };

/** Persistência. Todos os tempos em milissegundos desde a época. */
export interface Repo {
  upsertPlayer(p: Player, now: number): Promise<void>;
  /** Marca as runs abertas do usuário como `abandoned` e abre uma nova. */
  openRun(userId: string, seed: number, now: number): Promise<Run>;
  getRun(id: string): Promise<Run | null>;
  /** Grava o resultado só se a run ainda estiver `open`. Devolve false se ela já não estava aberta. */
  finishRun(id: string, result: FinishResult, now: number): Promise<boolean>;
  countRunsSince(userId: string, since: number): Promise<number>;
  /** Melhor pontuação de cada jogador entre runs `done`, maior primeiro. */
  leaderboard(limit: number): Promise<Entry[]>;
  rankOf(userId: string): Promise<{ position: number | null; best: number | null }>;
}

export interface DiscordClient {
  exchangeCode(code: string): Promise<{ access_token: string } | null>;
  me(token: string): Promise<Player | null>;
  guildIds(token: string): Promise<string[] | null>;
}
