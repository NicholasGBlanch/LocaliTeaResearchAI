// Usage:
//   npm run db:migrate             apply pending migrations
//   npm run db:migrate -- --status list migrations and when they were applied

import "./load-env";
import { migrate, migrationStatus } from "@/lib/migrations";

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set. Add it to .env.local (see README).");
  }

  if (process.argv.includes("--status")) {
    for (const { file, appliedAt } of await migrationStatus(connectionString)) {
      console.log(`${appliedAt ? "applied" : "pending"}  ${file}${appliedAt ? `  (${appliedAt.toISOString()})` : ""}`);
    }
    return;
  }

  const { applied } = await migrate(connectionString, console.log);
  console.log(applied.length ? `Applied ${applied.length} migration(s).` : "Database is up to date.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
