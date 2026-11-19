// Collect destination data from the online sources into the database.
//
//   npm run collect                          all supported countries and their cities
//   npm run collect -- --country brazil      one country (repeat the flag for more)
//   npm run collect -- --kind cafes          only one kind: cafes | culture | packing | climate
//   npm run collect -- --force               ignore freshness and fetch everything again

import "./load-env";
import { pool } from "@/lib/db";
import { collectCountries, type UnitResult } from "@/lib/pipeline/collect";
import type { DataKind } from "@/lib/pipeline/types";

const KINDS: DataKind[] = ["cafes", "culture", "packing", "climate"];

function argValues(flag: string) {
  const values: string[] = [];
  process.argv.forEach((arg, index) => {
    if (arg === flag && process.argv[index + 1]) values.push(process.argv[index + 1]);
    else if (arg.startsWith(`${flag}=`)) values.push(arg.slice(flag.length + 1));
  });
  return values;
}

function print(result: UnitResult) {
  const counts =
    result.status === "skipped" ? "" : ` found ${result.found}, stored ${result.stored}, rejected ${result.rejected}, deactivated ${result.deactivated}`;
  const message = result.message ? `  (${result.message})` : "";
  console.log(
    `${result.status.padEnd(9)} ${result.destination.padEnd(15)} ${result.kind.padEnd(8)} ${result.source.padEnd(16)}${counts}${message}`,
  );
}

async function main() {
  const kinds = argValues("--kind") as DataKind[];
  const unknown = kinds.filter((kind) => !KINDS.includes(kind));
  if (unknown.length) throw new Error(`Unknown --kind ${unknown.join(", ")}. Use one of: ${KINDS.join(", ")}.`);

  const started = Date.now();
  const results = await collectCountries(argValues("--country"), {
    force: process.argv.includes("--force"),
    kinds: kinds.length ? kinds : undefined,
    onResult: print,
  });

  const failed = results.filter((result) => result.status === "failed");
  const partial = results.filter((result) => result.status === "partial");
  console.log(
    `\nDone in ${Math.round((Date.now() - started) / 1000)}s: ${results.length - failed.length - partial.length} ok/skipped, ${partial.length} partial, ${failed.length} failed.`,
  );
  if (failed.length) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
