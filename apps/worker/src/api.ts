import { DT, replay } from '@cofre/core';
import { DiscordUnavailable } from './discordHttp';
import { recordMessage, type RecordMessage } from './records';
import { signTicket, TICKET_TTL_MS } from './ticket';
import type { DiscordClient, Player, Repo, Run } from './types';

export type Deps = {
  repo: Repo;
  discord: DiscordClient;
  env: { GUILD_ID: string };
  now: () => number;
  randomSeed: () => number;
  /** Posta o aviso de novo 1º lugar no canal (opcional; ausente = aviso desligado). */
  announce?: (msg: RecordMessage) => void;
  /** Chave HMAC dos tickets de sala (derivada do client secret). */
  ticketKey: CryptoKey;
};

const IDENTITY_TTL_MS = 5 * 60_000;
const RUNS_PER_HOUR = 120;
const MAX_GAME_MS = 30 * 60_000;
const MAX_TICKS = Math.ceil(MAX_GAME_MS / 1000 / DT);
const DURATION_SLACK_S = 2;
const MAX_PRESSES = 200_000;
const LEADERBOARD_SIZE = 10;

class HttpError extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// Cache de identidade por instância de DiscordClient: evita bater em /users/@me e /users/@me/guilds
// (rate limit baixo) a cada requisição.
type Identity = { player: Player; member: boolean; at: number };
const identityCache = new WeakMap<DiscordClient, Map<string, Identity>>();

async function authenticate(req: Request, deps: Deps): Promise<Player> {
  const header = req.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new HttpError(401, 'unauthorized');

  let cache = identityCache.get(deps.discord);
  if (!cache) identityCache.set(deps.discord, (cache = new Map()));
  const now = deps.now();
  let id = cache.get(token);
  if (!id || now - id.at > IDENTITY_TTL_MS) {
    const player = await deps.discord.me(token);
    if (!player) { cache.delete(token); throw new HttpError(401, 'unauthorized'); }
    const guilds = await deps.discord.guildIds(token);
    if (!guilds) throw new HttpError(401, 'unauthorized');
    id = { player, member: guilds.includes(deps.env.GUILD_ID), at: now };
    cache.set(token, id);
    if (id.member) await deps.repo.upsertPlayer(player, now);
  }
  if (!id.member) throw new HttpError(403, 'not_in_guild');
  return id.player;
}

async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function parsePresses(body: Record<string, unknown>): number[] {
  const p = body.presses;
  if (!Array.isArray(p) || p.length > MAX_PRESSES || !p.every((t) => Number.isSafeInteger(t))) {
    throw new HttpError(400, 'bad_payload');
  }
  return p as number[];
}

async function finished(run: Run, deps: Deps) {
  const { position } = await deps.repo.rankOf(run.user_id);
  return { score: run.score, safes: run.safes, position };
}

/** Run que não está mais aberta: reenvio idêntico de uma run `done` é idempotente; o resto é conflito. */
async function alreadyClosed(run: Run, hash: string, deps: Deps): Promise<Response> {
  if (run.status === 'done' && run.presses_hash === hash) return json(200, await finished(run, deps));
  if (run.status === 'done') throw new HttpError(409, 'already_finished');
  throw new HttpError(409, `run_${run.status}`);
}

async function finishRun(req: Request, runId: string, deps: Deps): Promise<Response> {
  const player = await authenticate(req, deps);
  const presses = parsePresses(await readJson(req));
  const run = await deps.repo.getRun(runId);
  if (!run) throw new HttpError(404, 'run_not_found');
  if (run.user_id !== player.user_id) throw new HttpError(403, 'not_your_run');

  const hash = await sha256Hex(presses.join(','));
  if (run.status !== 'open') return alreadyClosed(run, hash, deps);

  const now = deps.now();
  const result = replay(run.seed, presses, MAX_TICKS);
  let error: string | null = null;
  if (!result.ok) error = result.reason;
  else if (result.ticks * DT > (now - run.started_at) / 1000 + DURATION_SLACK_S) error = 'too_fast';

  // A gravação é condicional (só se ainda `open`): se outra requisição fechou a run no meio da
  // validação, responde a partir do estado gravado em vez de sobrescrevê-lo.
  const reread = async () => alreadyClosed((await deps.repo.getRun(run.id)) ?? run, hash, deps);
  if (error || !result.ok) {
    const wrote = await deps.repo.finishRun(run.id, { score: null, safes: null, status: 'rejected', presses_hash: hash }, now);
    if (!wrote) return reread();
    throw new HttpError(422, error ?? 'invalid');
  }
  // Topo lido antes da gravação. Duas finalizações simultâneas podem ler o mesmo topo; cada uma
  // anuncia no máximo uma vez, com o que leu (aceito no design).
  const [prevTop] = deps.announce ? await deps.repo.leaderboard(1) : [];
  const wrote = await deps.repo.finishRun(run.id, { score: result.score, safes: result.safes, status: 'done', presses_hash: hash }, now);
  if (!wrote) return reread();
  if (deps.announce) {
    const msg = recordMessage(prevTop ?? null, player, result.score, result.safes);
    if (msg) deps.announce(msg);
  }
  const { position } = await deps.repo.rankOf(player.user_id);
  return json(200, { score: result.score, safes: result.safes, position });
}

async function route(req: Request, deps: Deps): Promise<Response> {
  const { pathname } = new URL(req.url);
  const method = req.method.toUpperCase();

  if (method === 'POST' && pathname === '/api/token') {
    const { code } = await readJson(req);
    if (typeof code !== 'string' || !code) throw new HttpError(400, 'missing_code');
    const tok = await deps.discord.exchangeCode(code);
    if (!tok) throw new HttpError(400, 'invalid_code');
    return json(200, { access_token: tok.access_token });
  }

  if (method === 'POST' && pathname === '/api/runs') {
    const player = await authenticate(req, deps);
    const now = deps.now();
    if ((await deps.repo.countRunsSince(player.user_id, now - 3_600_000)) >= RUNS_PER_HOUR) {
      throw new HttpError(429, 'too_many_runs');
    }
    const run = await deps.repo.openRun(player.user_id, deps.randomSeed() >>> 0, now);
    return json(200, { runId: run.id, seed: run.seed });
  }

  const finish = /^\/api\/runs\/([^/]+)\/finish$/.exec(pathname);
  if (method === 'POST' && finish) return finishRun(req, decodeURIComponent(finish[1]!), deps);

  if (method === 'POST' && pathname === '/api/room-ticket') {
    const player = await authenticate(req, deps);
    const { instanceId } = await readJson(req);
    if (typeof instanceId !== 'string' || instanceId.length < 1 || instanceId.length > 100) {
      throw new HttpError(400, 'bad_instance');
    }
    const ticket = await signTicket(deps.ticketKey, {
      uid: player.user_id, name: player.username, avatar: player.avatar, room: instanceId, exp: deps.now() + TICKET_TTL_MS,
    });
    return json(200, { ticket });
  }

  if (method === 'GET' && pathname === '/api/leaderboard') {
    const player = await authenticate(req, deps);
    const [top, me] = await Promise.all([deps.repo.leaderboard(LEADERBOARD_SIZE), deps.repo.rankOf(player.user_id)]);
    return json(200, { top, me });
  }

  throw new HttpError(404, 'not_found');
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  try {
    return await route(req, deps);
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.code });
    if (e instanceof DiscordUnavailable) return json(503, { error: 'discord_unavailable' });
    console.error('erro inesperado na API', e);
    return json(500, { error: 'internal' });
  }
}
