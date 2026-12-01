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
    "mobile/**", // the Expo app has its own lint setup (mobile/eslint.config.js)
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Python virtualenvs (third-party JS inside site-packages) and OCR benchmark output.
    "backend/venv/**",
    ".venv-ocr-bench*/**",
    "ocr_samples/**",
    // Generated Playwright output (minified trace viewer).
    "test-results/**",
    "playwright-report/**",
  ]),
]);

export default eslintConfig;
