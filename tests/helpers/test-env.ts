// Point the app's database pool at the test database. Import this first in
// every integration test, before anything that imports src/lib/db.ts.
//
// The test database defaults to DATABASE_URL with "_test" added to the
// database name (localitea -> localitea_test); set TEST_DATABASE_URL to
// use a different one.

import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

export function testDatabaseUrl() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL (or TEST_DATABASE_URL) to run database tests.");
  const url = new URL(process.env.DATABASE_URL);
  const name = url.pathname.slice(1);
  url.pathname = `/${name.endsWith("_test") ? name : `${name}_test`}`;
  return url.toString();
}

process.env.DATABASE_URL = testDatabaseUrl();
