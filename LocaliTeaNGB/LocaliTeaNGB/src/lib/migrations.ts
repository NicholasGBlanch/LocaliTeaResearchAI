// Applies the SQL files in db/migrations in filename order and records each
// one in schemaMigrations, so every database ends up with the same schema.

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";

const MIGRATIONS_DIR = path.join(process.cwd(), "db", "migrations");

// Databases created by hand from the old db/schema.sql and db/seed.sql
// already contain these two migrations.
const BASELINE_SCHEMA = "0001_schema_v4.sql";
const BASELINE_SEED = "0002_seed_v4.sql";

export type MigrationResult = { applied: string[]; baselined: string[] };

export async function listMigrationFiles() {
  return (await readdir(MIGRATIONS_DIR)).filter((file) => file.endsWith(".sql")).sort();
}

export async function migrate(
  connectionString: string,
  log: (message: string) => void = () => {},
): Promise<MigrationResult> {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query(`
      create table if not exists schemaMigrations (
        version   varchar(200) primary key,
        appliedAt timestamptz not null default now()
      )`);

    const baselined = await baselineExistingDatabase(client, log);
    const done = new Set(
      (await client.query<{ version: string }>("select version from schemaMigrations")).rows.map(
        (row) => row.version,
      ),
    );

    const applied: string[] = [];
    for (const file of await listMigrationFiles()) {
      if (done.has(file)) continue;
      const sql = await readFile(path.join(MIGRATIONS_DIR, file), "utf8");
      log(`Applying ${file}…`);
      await client.query("begin");
      try {
        await client.query(sql);
        await client.query("insert into schemaMigrations (version) values ($1)", [file]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw new Error(`Migration ${file} failed and was rolled back: ${(error as Error).message}`);
      }
      applied.push(file);
    }
    return { applied, baselined };
  } finally {
    await client.end();
  }
}

// Record the v4 baseline as applied when the tables already exist but the
// database has never been migrated by this runner.
async function baselineExistingDatabase(client: Client, log: (message: string) => void) {
  const { rows } = await client.query<{ count: string }>("select count(*) from schemaMigrations");
  if (Number(rows[0].count) > 0) return [];

  const usersTable = await client.query("select to_regclass('public.users') as name");
  if (!usersTable.rows[0].name) return [];

  const baselined = [BASELINE_SCHEMA];
  const seeded = await client.query("select exists (select 1 from destinations) as seeded");
  if (seeded.rows[0].seeded) baselined.push(BASELINE_SEED);

  for (const version of baselined) {
    await client.query("insert into schemaMigrations (version) values ($1)", [version]);
  }
  log(`Existing v4 database detected; marked ${baselined.join(", ")} as already applied.`);
  return baselined;
}

export async function migrationStatus(connectionString: string) {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    const exists = await client.query("select to_regclass('public.schemamigrations') as name");
    const done = exists.rows[0].name
      ? new Map(
          (
            await client.query<{ version: string; appliedat: Date }>(
              "select version, appliedAt from schemaMigrations",
            )
          ).rows.map((row) => [row.version, row.appliedat]),
        )
      : new Map<string, Date>();
    return (await listMigrationFiles()).map((file) => ({
      file,
      appliedAt: done.get(file) ?? null,
    }));
  } finally {
    await client.end();
  }
}
