import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/** Talks to the real Sarvam API and uses credits. Run with `npm run eval:language`. */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/empty.ts", import.meta.url)),
    },
  },
  test: { include: ["evals/**/*.eval.ts"], testTimeout: 90_000, maxConcurrency: 6 },
});
