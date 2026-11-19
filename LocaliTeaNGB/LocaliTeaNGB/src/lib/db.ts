// The database connection for the whole app.
// Any file that needs data imports "pool" from here.

import { Pool } from "pg";

// A pool is a set of reusable connections to Postgres.
// DATABASE_URL comes from .env.local, so the password never goes in the code.
// In development the pool is kept on globalThis so hot reloads reuse it
// instead of opening new connections each time.
const globalForPool = globalThis as unknown as { localiteaPool?: Pool };

export const pool =
  globalForPool.localiteaPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
  });

if (process.env.NODE_ENV !== "production") globalForPool.localiteaPool = pool;
