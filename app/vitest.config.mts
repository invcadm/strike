import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@strike/sdk": path.resolve(__dirname, "../packages/strike-sdk/src/index.ts"),
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    env: {
      NEXT_PUBLIC_SOLANA_CLUSTER: "devnet",
      NEXT_PUBLIC_RPC_URL: "https://api.devnet.solana.com",
      RPC_UPSTREAM_URL: "https://api.devnet.solana.com",
    },
  },
});
