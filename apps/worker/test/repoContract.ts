import { beforeEach, describe, expect, test } from 'vitest';
import type { Repo } from '../src/types';

const alice = { user_id: 'a', username: 'alice', avatar: null };
const bob = { user_id: 'b', username: 'bob', avatar: 'h' };

/** Suíte de contrato: qualquer implementação de Repo precisa passar. */
export function describeRepo(name: string, factory: () => Promise<Repo>) {
  describe(`Repo contract: ${name}`, () => {
    let repo: Repo;
    beforeEach(async () => {
      repo = await factory();
      await repo.upsertPlayer(alice, 1);
      await repo.upsertPlayer(bob, 1);
    });

    const finish = (id: string, score: number) =>
      repo.finishRun(id, { score, safes: 0, status: 'done', presses_hash: 'h' + score }, 100);

    test('abre run aberta com seed', async () => {
      const r = await repo.openRun('a', 77, 10);
      expect(r).toMatchObject({ user_id: 'a', seed: 77, started_at: 10, status: 'open', score: null });
      expect(await repo.getRun(r.id)).toEqual(r);
    });

    test('abrir outra run abandona a anterior', async () => {
      const r1 = await repo.openRun('a', 1, 10);
      await repo.openRun('a', 2, 20);
      expect((await repo.getRun(r1.id))!.status).toBe('abandoned');
    });

    test('getRun inexistente', async () => {
      expect(await repo.getRun('nope')).toBeNull();
    });

    test('finishRun grava resultado', async () => {
      const r = await repo.openRun('a', 1, 10);
      await repo.finishRun(r.id, { score: 50, safes: 1, status: 'done', presses_hash: 'x' }, 99);
      expect(await repo.getRun(r.id)).toMatchObject({ status: 'done', score: 50, safes: 1, presses_hash: 'x', finished_at: 99 });
    });

    test('finishRun só grava run aberta', async () => {
      const r1 = await repo.openRun('a', 1, 10);
      await repo.openRun('a', 2, 20);
      expect(await repo.finishRun(r1.id, { score: 9, safes: 0, status: 'done', presses_hash: 'x' }, 30)).toBe(false);
      expect((await repo.getRun(r1.id))!.status).toBe('abandoned');
      const r2 = await repo.openRun('a', 3, 40);
      expect(await repo.finishRun(r2.id, { score: 9, safes: 0, status: 'done', presses_hash: 'x' }, 50)).toBe(true);
      expect(await repo.finishRun(r2.id, { score: 1, safes: 0, status: 'done', presses_hash: 'y' }, 60)).toBe(false);
      expect((await repo.getRun(r2.id))!.score).toBe(9);
    });

    test('countRunsSince conta só do usuário e na janela', async () => {
      await repo.openRun('a', 1, 10);
      await repo.openRun('a', 1, 20);
      await repo.openRun('b', 1, 30);
      expect(await repo.countRunsSince('a', 15)).toBe(1);
      expect(await repo.countRunsSince('a', 0)).toBe(2);
    });

    test('leaderboard usa a melhor run done de cada um, ordenada', async () => {
      const a1 = await repo.openRun('a', 1, 1); await finish(a1.id, 100);
      const a2 = await repo.openRun('a', 1, 2); await finish(a2.id, 300);
      const b1 = await repo.openRun('b', 1, 3); await finish(b1.id, 200);
      const rej = await repo.openRun('b', 1, 4);
      await repo.finishRun(rej.id, { score: null, safes: null, status: 'rejected', presses_hash: 'z' }, 5);
      await repo.openRun('b', 1, 6); // aberta, não conta
      const lb = await repo.leaderboard(10);
      expect(lb.map((e) => [e.username, e.best])).toEqual([['alice', 300], ['bob', 200]]);
      expect(lb[1]!.avatar).toBe('h');
      expect(await repo.rankOf('b')).toEqual({ position: 2, best: 200 });
      expect(await repo.leaderboard(1)).toHaveLength(1);
    });

    test('rankOf sem runs', async () => {
      expect(await repo.rankOf('a')).toEqual({ position: null, best: null });
    });

    test('upsertPlayer atualiza nome', async () => {
      await repo.upsertPlayer({ ...alice, username: 'alice2' }, 2);
      const r = await repo.openRun('a', 1, 1); await finish(r.id, 10);
      expect((await repo.leaderboard(5))[0]!.username).toBe('alice2');
    });
  });
}
