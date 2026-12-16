export type LeaderboardEntry = { user_id: string; username: string; avatar: string | null; best: number };
export type Leaderboard = { top: LeaderboardEntry[]; me: { position: number | null; best: number | null } };
export type FinishResponse = { score: number; safes: number; position: number | null };

/** Serviços de ranking. `null` no modo dev (fora do Discord): jogo local, sem ranking. */
export interface Services {
  startRun(): Promise<{ runId: string; seed: number }>;
  finishRun(runId: string, presses: number[]): Promise<FinishResponse>;
  leaderboard(): Promise<Leaderboard>;
}
