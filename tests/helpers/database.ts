// Recreate the test database schema from the migrations. Refuses to touch
// any database whose name doesn't end in "_test".

import { Client } from "pg";
import { migrate } from "@/lib/migrations";

export async function resetTestDatabase(connectionString = process.env.DATABASE_URL!) {
  const url = new URL(connectionString);
  const name = decodeURIComponent(url.pathname.slice(1));
  if (!name.endsWith("_test")) {
    throw new Error(`Refusing to reset "${name}": test database names must end in _test.`);
  }

  const admin = new URL(connectionString);
  admin.pathname = "/postgres";
  const server = new Client({ connectionString: admin.toString() });
  await server.connect();
  try {
    const exists = await server.query("select 1 from pg_database where datname = $1", [name]);
    if (!exists.rowCount) await server.query(`create database "${name.replace(/"/g, '""')}"`);
  } finally {
    await server.end();
  }

  const db = new Client({ connectionString });
  await db.connect();
  try {
    await db.query("drop schema public cascade; create schema public;");
  } finally {
    await db.end();
  }
  await migrate(connectionString);
}
