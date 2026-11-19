// The end-to-end run uses its own database (DATABASE_URL + "_e2e_test", or
// E2E_DATABASE_URL), so the integration tests, which reset the shared test
// database, can't change the data it collected. Import before test-env.

import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

if (process.env.E2E_DATABASE_URL) {
  process.env.TEST_DATABASE_URL = process.env.E2E_DATABASE_URL;
} else if (process.env.DATABASE_URL) {
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = `/${url.pathname.slice(1).replace(/_test$/, "")}_e2e_test`;
  process.env.TEST_DATABASE_URL = url.toString();
}
