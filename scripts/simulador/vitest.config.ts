import path from "node:path";
import { defineConfig } from "vitest/config";

const raiz = path.resolve(__dirname, "../..");

export default defineConfig({
  root: __dirname,
  resolve: {
    alias: [
      { find: /^server-only$/, replacement: path.resolve(__dirname, "vazio.ts") },
      { find: /^@\//, replacement: `${raiz}/src/` },
    ],
  },
  test: {
    environment: "node",
    include: ["*.sim.ts"],
    fileParallelism: false,
    testTimeout: 60 * 60_000,
    hookTimeout: 60_000,
    setupFiles: ["./preparar.ts"],
  },
});
