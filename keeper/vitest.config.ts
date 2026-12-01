import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: { "@strike/sdk": path.resolve(__dirname, "../packages/strike-sdk/src/index.ts") },
  },
});
