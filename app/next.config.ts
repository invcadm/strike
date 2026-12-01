import path from "node:path";
import type { NextConfig } from "next";

const sdkSrc = path.resolve(__dirname, "../packages/strike-sdk/src/index.ts");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // @strike/sdk is consumed from source (its dist can be stale); tsconfig `paths` points here too.
  transpilePackages: ["@strike/sdk"],
  webpack: (config, { isServer }) => {
    config.resolve.alias = { ...config.resolve.alias, "@strike/sdk$": sdkSrc };
    // @anchor-lang/core's browser build still references `fs` (unused in the browser).
    if (!isServer) config.resolve.fallback = { ...config.resolve.fallback, fs: false };
    return config;
  },
};

export default nextConfig;
