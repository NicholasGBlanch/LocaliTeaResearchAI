// End-to-end run against the real sources and a real server:
//   1. reset the e2e database (DATABASE_URL + "_e2e_test") and run migrations
//   2. collect data for all countries from the live online sources
//   3. build the app and start it on port 3100 with that database
//   4. run tests/e2e against it over HTTP, then stop the server
//
//   npm run test:e2e                  everything
//   npm run test:e2e -- --no-build    reuse the last production build
//   npm run test:e2e -- --no-collect  keep the e2e database as it is

import "../tests/helpers/e2e-env";
import "../tests/helpers/test-env";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { pool } from "@/lib/db";
import { collectCountries } from "@/lib/pipeline/collect";
import { resetTestDatabase } from "../tests/helpers/database";

const PORT = 3100;
const BASE_URL = `http://localhost:${PORT}`;
const isWindows = process.platform === "win32";

function run(command: string, args: string[], env: Record<string, string> = {}) {
  const result = spawnSync(command, args, { stdio: "inherit", shell: isWindows, env: { ...process.env, ...env } });
  return result.status ?? 1;
}

async function waitForServer(timeoutMs = 60_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      if ((await fetch(`${BASE_URL}/api/destinations`)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`The server did not start on ${BASE_URL} within ${timeoutMs / 1000}s.`);
}

function stop(server: ChildProcess) {
  if (!server.pid) return;
  if (isWindows) spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
  else server.kill("SIGTERM");
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL!;
  if (!process.argv.includes("--no-collect")) {
    console.log(`Resetting ${new URL(databaseUrl).pathname.slice(1)} and collecting from the live sources…`);
    await resetTestDatabase(databaseUrl);
    const results = await collectCountries(undefined, {
      onResult: (result) => console.log(`  ${result.status.padEnd(9)} ${result.destination.padEnd(15)} ${result.kind.padEnd(8)} ${result.source}${result.message ? ` (${result.message})` : ""}`),
    });
    const failed = results.filter((result) => result.status === "failed").length;
    console.log(`Collection finished: ${results.length - failed} ok, ${failed} failed.\n`);
  }
  await pool.end();

  if (!process.argv.includes("--no-build") && run("npx", ["next", "build"]) !== 0) {
    throw new Error("next build failed.");
  }

  const server = spawn("npx", ["next", "start", "-p", String(PORT)], {
    shell: isWindows,
    stdio: ["ignore", "inherit", "inherit"],
    env: { ...process.env, DATABASE_URL: databaseUrl },
  });
  try {
    await waitForServer();
    const status = run("npx", ["tsx", "--test", "--test-concurrency=1", "tests/e2e/**/*.test.ts"], { E2E_BASE_URL: BASE_URL });
    process.exitCode = status;
  } finally {
    stop(server);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
