import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "tmp/**",
    // Exclude nested project copies and third-party map libraries.
    "LocaliTeaNGB/**",
    "public/maps/shared/vendor/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
