import { readFileSync } from 'node:fs';
import { afterAll } from 'vitest';
import { Miniflare } from 'miniflare';
import { D1Repo } from '../src/d1repo';
import { describeRepo } from './repoContract';

const schema = readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8');
const instances: Miniflare[] = [];

describeRepo('D1Repo (miniflare)', async () => {
  const mf = new Miniflare({ modules: true, script: 'export default { fetch() { return new Response() } }', d1Databases: ['DB'] });
  instances.push(mf);
  const db = await mf.getD1Database('DB');
  for (const stmt of schema.split(';').map((s) => s.trim()).filter(Boolean)) await db.prepare(stmt).run();
  return new D1Repo(db as any);
});

afterAll(async () => { await Promise.all(instances.map((m) => m.dispose())); });
