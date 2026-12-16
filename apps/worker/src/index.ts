import type { D1Database, Fetcher } from '@cloudflare/workers-types';
import { handle } from './api';
import { D1Repo } from './d1repo';
import { DiscordHttp } from './discordHttp';

export type Env = {
  DB: D1Database;
  ASSETS: Fetcher;
  DISCORD_CLIENT_ID: string;
  DISCORD_CLIENT_SECRET: string;
  TRUPE_GUILD_ID: string;
};

let discord: DiscordHttp | null = null;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req as never) as unknown as Response;
    // Instância reaproveitada no isolate para o cache de identidade da API funcionar entre requests.
    discord ??= new DiscordHttp(env.DISCORD_CLIENT_ID, env.DISCORD_CLIENT_SECRET);
    return handle(req, {
      repo: new D1Repo(env.DB),
      discord,
      env: { TRUPE_GUILD_ID: env.TRUPE_GUILD_ID },
      now: () => Date.now(),
      randomSeed: () => crypto.getRandomValues(new Uint32Array(1))[0]!,
    });
  },
};
