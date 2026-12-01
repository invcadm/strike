/** Standard normal CDF via erf (Abramowitz & Stegun 7.1.26, |err| < 1.5e-7). */
export function normCdf(z: number): number {
  if (z < -8) return 0;
  if (z > 8) return 1;
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-x * x);
  return 0.5 * (1 + sign * y);
}

const SECONDS_PER_YEAR = 365 * 24 * 3600;

/**
 * Driftless lognormal probability that the price is below K (Below) or above K (Above)
 * at expiry: p_below = Φ(ln(K/S) / (σ√T)). Ignores the -σ²/2 term; fine at daily horizons.
 */
export function fairProbability(
  spot: number,
  strike: number,
  sigmaAnnual: number,
  secondsToExpiry: number,
  direction: 0 | 1,
): number {
  const t = Math.max(secondsToExpiry, 1) / SECONDS_PER_YEAR;
  const z = Math.log(strike / spot) / (sigmaAnnual * Math.sqrt(t));
  const below = normCdf(z);
  return direction === 0 ? below : 1 - below;
}

export function clampBps(p: number): number {
  return Math.min(9900, Math.max(100, Math.round(p * 10_000)));
}

export function roundToTick(x: number, tick: number): number {
  const r = Math.round(x / tick) * tick;
  return Number(r.toFixed(8));
}
