// The database connection for the whole app.
// Any file that needs data imports "pool" from here.

import { Pool } from "pg";

// A pool is a set of reusable connections to Postgres.
// DATABASE_URL comes from .env.local, so the password never goes in the code.
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});