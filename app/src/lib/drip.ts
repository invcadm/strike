/**
 * Devnet SOL drip: burner wallets get 1,000 mUSDC from the pm-AMM faucet, but that
 * faucet no longer drips SOL (`sol: 0`), so a fresh burner cannot pay fees.
 * The app tops them up from a small hot wallet, with guards.
 *
 * Pure decision logic lives here so it can be unit-tested without a chain.
 */

export interface DripLimits {
  /** Lamports sent per wallet. */
  amountLamports: number;
  /** Above this balance the wallet does not need a drip. */
  minSolLamports: number;
  /** Wallet must already hold at least this much mUSDC (proves it passed the pm-AMM faucet). */
  minUsdcRaw: bigint;
  /** Minimum time between drips to the same wallet. */
  cooldownMs: number;
  /** Total lamports this process may send per UTC day. */
  dailyCapLamports: number;
}

export const DEFAULT_LIMITS: DripLimits = {
  amountLamports: 20_000_000, // 0.02 SOL
  minSolLamports: 8_000_000, // 0.008 SOL
  minUsdcRaw: 1_000_000n, // 1 mUSDC
  cooldownMs: 12 * 60 * 60 * 1000,
  dailyCapLamports: 300_000_000, // 0.3 SOL
};

export type DripReason = "has-sol" | "no-usdc" | "cooldown" | "daily-cap";

export interface DripInput {
  solLamports: number;
  usdcRaw: bigint;
  /** Epoch ms of the last drip to this wallet, or null. */
  lastDripAt: number | null;
  dailySpentLamports: number;
  now: number;
}

export type DripDecision = { ok: true } | { ok: false; reason: DripReason };

export function dripDecision(p: DripInput, limits: DripLimits = DEFAULT_LIMITS): DripDecision {
  if (p.solLamports >= limits.minSolLamports) return { ok: false, reason: "has-sol" };
  if (p.usdcRaw < limits.minUsdcRaw) return { ok: false, reason: "no-usdc" };
  if (p.lastDripAt !== null && p.now - p.lastDripAt < limits.cooldownMs) {
    return { ok: false, reason: "cooldown" };
  }
  if (p.dailySpentLamports + limits.amountLamports > limits.dailyCapLamports) {
    return { ok: false, reason: "daily-cap" };
  }
  return { ok: true };
}

/** Human message for the UI. */
export function dripReasonText(reason: DripReason): string {
  switch (reason) {
    case "has-sol":
      return "This wallet already has enough SOL for fees.";
    case "no-usdc":
      return "No test mUSDC in this wallet yet. The SOL top-up only applies to funded burners.";
    case "cooldown":
      return "This wallet already received test SOL recently.";
    case "daily-cap":
      return "The test-SOL budget for today is used up. Try again tomorrow, or use faucet.solana.com.";
  }
}

/** Only ever run on a devnet/local RPC. */
export function isDevnetRpc(url: string): boolean {
  const u = url.toLowerCase();
  return u.includes("devnet") || u.includes("127.0.0.1") || u.includes("localhost") || u.includes("testnet");
}