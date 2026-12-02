import { describe, expect, it } from "vitest";
import { DEFAULT_LIMITS, dripDecision, dripReasonText, isDevnetRpc } from "./drip";

const base = {
  solLamports: 0,
  usdcRaw: 1_000_000_000n,
  lastDripAt: null,
  dailySpentLamports: 0,
  now: Date.UTC(2026, 11, 2, 10, 0, 0),
};

describe("dripDecision", () => {
  it("drips to a wallet with mUSDC and no SOL", () => {
    expect(dripDecision(base)).toEqual({ ok: true });
  });

  it("skips wallets that already have SOL", () => {
    expect(dripDecision({ ...base, solLamports: DEFAULT_LIMITS.minSolLamports })).toEqual({
      ok: false,
      reason: "has-sol",
    });
  });

  it("refuses wallets with no mUSDC (must have used the pm-AMM faucet)", () => {
    expect(dripDecision({ ...base, usdcRaw: 0n })).toEqual({ ok: false, reason: "no-usdc" });
    expect(dripDecision({ ...base, usdcRaw: 999_999n })).toEqual({ ok: false, reason: "no-usdc" });
  });

  it("enforces the per-wallet cooldown", () => {
    const last = base.now - DEFAULT_LIMITS.cooldownMs + 1;
    expect(dripDecision({ ...base, lastDripAt: last })).toEqual({ ok: false, reason: "cooldown" });
    const old = base.now - DEFAULT_LIMITS.cooldownMs;
    expect(dripDecision({ ...base, lastDripAt: old })).toEqual({ ok: true });
    expect(dripDecision({ ...base, lastDripAt: 0 })).toEqual({ ok: true });
  });

  it("enforces the daily cap", () => {
    const spent = DEFAULT_LIMITS.dailyCapLamports - DEFAULT_LIMITS.amountLamports;
    expect(dripDecision({ ...base, dailySpentLamports: spent })).toEqual({ ok: true });
    expect(dripDecision({ ...base, dailySpentLamports: spent + 1 })).toEqual({
      ok: false,
      reason: "daily-cap",
    });
  });

  it("has a message for every reason", () => {
    for (const r of ["has-sol", "no-usdc", "cooldown", "daily-cap"] as const) {
      expect(dripReasonText(r).length).toBeGreaterThan(10);
    }
  });
});

describe("isDevnetRpc", () => {
  it("allows devnet and localhost only", () => {
    expect(isDevnetRpc("https://api.devnet.solana.com")).toBe(true);
    expect(isDevnetRpc("http://127.0.0.1:8899")).toBe(true);
    expect(isDevnetRpc("http://localhost:8899")).toBe(true);
    expect(isDevnetRpc("https://api.mainnet-beta.solana.com")).toBe(false);
    expect(isDevnetRpc("https://solana-mainnet.g.alchemy.com/v2/x")).toBe(false);
  });
});