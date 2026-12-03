/**
 * Pure pm-AMM quoting (raw 6-dp units throughout). No chain deps, unit-tested.
 *
 * Every pm-AMM swap runs `accrue` first, which scales both virtual reserves by
 * L_eff(now) / L_eff(last accrual): the price is preserved since the last accrual,
 * p = Φ((y−x)/L_last). Quoting on the stored reserves with L_eff(now) (the formula in the
 * SDK docs) overstates output on markets that have not traded for a while; this model
 * matched devnet `simulateTransaction` output to within a few raw units.
 */
import { capitalPhi, estimateSwapOutput, phi, priceFromReserves } from "@pm-amm/sdk/math";

export const FEE = 0.02;
/**
 * Default min-output tolerance. 0.5% is the tightest option the UI offers and the
 * safest default on a thin book: it bounds how much value a sandwicher can extract
 * from a single swap. Users can loosen it per-trade; never lower it below this.
 */
export const DEFAULT_SLIPPAGE = 0.005;
/** Absolute ceiling; anything looser is refused (front-run protection). */
export const MAX_SLIPPAGE = 0.05;

export type Side = "yes" | "no";

export interface Pool {
  /** YES reserve (raw). */
  x: number;
  /** NO reserve (raw). */
  y: number;
  lEff: number;
}

const Y = (u: number, l: number) => l * (u * capitalPhi(u) + phi(u));
const X = (u: number, l: number) => Y(u, l) - l * u;

/** Pool state as the program will see it at `nowSecs` (after its internal accrue). */
export function poolAt(
  reserveYes: number,
  reserveNo: number,
  lZero: number,
  endTs: number,
  lastAccrualTs: number,
  nowSecs: number,
): Pool {
  const lEff = lZero * Math.sqrt(Math.max(endTs - nowSecs, 1));
  const lLast = lZero * Math.sqrt(Math.max(endTs - Math.min(lastAccrualTs, nowSecs), 1));
  if (lEff <= 0 || lLast <= 0) return { x: reserveYes, y: reserveNo, lEff: 0 };
  const k = lEff / lLast;
  return { x: reserveYes * k, y: reserveNo * k, lEff };
}

export function yesPrice(p: Pool): number {
  if (p.lEff <= 0) return 0.5;
  return priceFromReserves(p.x, p.y, p.lEff);
}

export function sidePrice(p: Pool, side: Side): number {
  const yes = yesPrice(p);
  return side === "yes" ? yes : 1 - yes;
}

export interface BuyQuote {
  side: Side;
  amountIn: number;
  fee: number;
  output: number;
  minOut: number;
  /** USDC paid per token, fee included. */
  avgPrice: number;
  priceBefore: number;
  priceAfter: number;
}

export function quoteBuy(pool: Pool, amountIn: number, side: Side, slippage = DEFAULT_SLIPPAGE): BuyQuote {
  const amt = Math.max(0, Math.floor(amountIn));
  const slip = Math.min(Math.max(slippage, 0), MAX_SLIPPAGE);
  const fee = Math.floor(amt * FEE);
  const net = amt - fee;
  const est = estimateSwapOutput(pool.x, pool.y, pool.lEff, net, side);
  const output = Math.floor(est.output);
  const yesAfter = est.priceAfter;
  return {
    side,
    amountIn: amt,
    fee,
    output,
    minOut: Math.floor(output * (1 - slip)),
    avgPrice: output > 0 ? amt / output : 0,
    priceBefore: sidePrice(pool, side),
    priceAfter: side === "yes" ? yesAfter : 1 - yesAfter,
  };
}

/**
 * Smallest USDC input (raw, fee included) whose quoted output is >= `payout` tokens.
 * Returns null if the pool cannot deliver that many tokens for up to `maxIn`.
 */
export function sizeForPayout(
  pool: Pool,
  payout: number,
  side: Side = "yes",
  slippage = DEFAULT_SLIPPAGE,
  maxIn = payout,
): BuyQuote | null {
  if (payout <= 0 || pool.lEff <= 0) return null;
  const out = (a: number) => quoteBuy(pool, a, side, slippage).output;
  let hi = Math.ceil(maxIn);
  if (out(hi) < payout) return null;
  let lo = 0;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (out(mid) >= payout) hi = mid;
    else lo = mid;
  }
  return quoteBuy(pool, hi, side, slippage);
}

export interface SellQuote {
  side: Side;
  amountIn: number;
  gross: number;
  fee: number;
  output: number;
  minOut: number;
  avgPrice: number;
}

/**
 * Sell `amountIn` YES (or NO) tokens for USDC. The pool takes the tokens, burns c pairs
 * and pays c USDC, where c keeps the pool on the curve: u' = u ∓ q/L.
 * The 2% fee comes off the curve output.
 */
export function quoteSell(pool: Pool, amountIn: number, side: Side, slippage = DEFAULT_SLIPPAGE): SellQuote {
  const q = Math.max(0, Math.floor(amountIn));
  const slip = Math.min(Math.max(slippage, 0), MAX_SLIPPAGE);
  let gross = 0;
  if (q > 0 && pool.lEff > 0) {
    const u = (pool.y - pool.x) / pool.lEff;
    if (side === "yes") gross = pool.y - Y(u - q / pool.lEff, pool.lEff);
    else gross = pool.x - X(u + q / pool.lEff, pool.lEff);
  }
  gross = Math.max(0, Math.min(Math.floor(gross), q));
  const fee = Math.ceil(gross * FEE);
  const output = Math.max(0, gross - fee);
  return {
    side,
    amountIn: q,
    gross,
    fee,
    output,
    minOut: Math.floor(output * (1 - slip)),
    avgPrice: q > 0 ? output / q : 0,
  };
}
