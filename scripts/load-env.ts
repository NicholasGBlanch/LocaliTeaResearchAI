// Load .env files the same way Next.js does. Import this first in every
// script, before anything that reads process.env (such as src/lib/db.ts).

import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());
