// Picks the database from the environment:
//   DATABASE_URL set -> Postgres (on Vercel: add a Postgres database from the Vercel Marketplace; it sets DATABASE_URL)
//   otherwise        -> embedded Postgres (PGlite) in DATA_DIR (default server/data/pg). On Vercel that is
//                       in memory only: NOT persistent and not shared between instances.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createStore } from './db.js';
import { importLegacy } from './legacy.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export async function connect() {
  if (process.env.DATABASE_URL) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL) ? false : { rejectUnauthorized: false },
      max: 3,
    });
    return {
      kind: 'postgres', persistent: true,
      db: {
        query: (sql, params) => pool.query(sql, params),
        async tx(fn) {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            const out = await fn(async (sql, params) => (await client.query(sql, params)).rows);
            await client.query('COMMIT');
            return out;
          } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
        },
      },
    };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const onVercel = !!process.env.VERCEL;
  const dir = onVercel ? 'memory://' : (process.env.DATA_DIR ? path.join(process.env.DATA_DIR, 'pg') : path.resolve(here, '../../data/pg'));
  if (!onVercel) fs.mkdirSync(dir, { recursive: true });
  return { kind: 'embedded', persistent: !onVercel, dir, db: pgliteAdapter(new PGlite(dir)) };
}

export function pgliteAdapter(lite) {
  let chain = Promise.resolve(); // PGlite runs one thing at a time; queue so a transaction isn't interleaved
  const run = (fn) => { const p = chain.then(fn); chain = p.catch(() => {}); return p; };
  return {
    query: (sql, params) => run(() => lite.query(sql, params)),
    tx: (fn) => run(() => lite.transaction((t) => fn(async (sql, params) => (await t.query(sql, params)).rows))),
  };
}

export async function openStore() {
  const c = await connect();
  const store = createStore(c.db, { kind: c.kind, persistent: c.persistent });
  await store.init();
  await importLegacy(store, { dataDir: process.env.DATA_DIR || path.resolve(here, '../../data'), db: c.db }).catch((e) => console.error('Legacy import failed:', e));
  return store;
}
