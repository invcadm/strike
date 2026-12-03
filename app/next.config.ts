import path from "node:path";
import type { NextConfig } from "next";

const sdkSrc = path.resolve(__dirname, "../packages/strike-sdk/src/index.ts");

/**
 * Security headers. CSP is deliberately "compatible-strict": Next injects inline
 * bootstrap scripts/styles, and wallet adapters open websockets, so `'unsafe-inline'`
 * and `https:`/`wss:` connections are allowed. The parts that actually matter here are
 * `frame-ancestors`/`object-src`/`base-uri` (clickjacking + injection containment).
 * Set CSP_REPORT_ONLY=1 to ship it as a report-only header while tuning.
 */
const isProd = process.env.NODE_ENV === "production";

// Only the configured RPC (plus Solana's own hosts) is reachable from the page.
const rpcUrl = process.env.NEXT_PUBLIC_RPC_URL ?? "https://api.devnet.solana.com";
const rpcOrigin = (() => {
  try {
    return new URL(rpcUrl).origin;
  } catch {
    return null;
  }
})();

const csp = [
  "default-src 'self'",
  // Next dev uses eval for HMR; production does not.
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self'${rpcOrigin ? ` ${rpcOrigin}` : ""} https://*.solana.com wss:`,
  "frame-ancestors 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  // Belt-and-braces on HTTPS; harmless in dev only if you never mix schemes.
  ...(isProd ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  {
    key: process.env.CSP_REPORT_ONLY === "1" ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy",
    value: csp,
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Don't advertise the framework version.
  poweredByHeader: false,
  // Never ship source maps to the browser in production.
  productionBrowserSourceMaps: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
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
