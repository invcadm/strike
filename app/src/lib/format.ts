import { USDC_UNIT } from "./config";

export function usd(n: number | null | undefined, decimals = 2): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

/** Raw 6-dp amount → "12.34". */
export function units(raw: number | bigint, decimals = 2): string {
  const n = Number(raw) / USDC_UNIT;
  return n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function pct(p: number | null | undefined, decimals = 1): string {
  if (p == null || !Number.isFinite(p)) return "—";
  return `${(p * 100).toFixed(decimals)}%`;
}

export function shortAddr(a: string, n = 4): string {
  return a.length <= n * 2 + 1 ? a : `${a.slice(0, n)}…${a.slice(-n)}`;
}

export function duration(secs: number): string {
  if (secs <= 0) return "0s";
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.floor(secs % 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, "0")}s`;
  return `${s}s`;
}

export function hhmmss(ts: number): string {
  return new Date(ts * 1000).toISOString().slice(11, 19);
}

/** Parse a user-typed number; empty/invalid → NaN. */
export function parseNum(s: string): number {
  const t = s.replace(/[, $]/g, "");
  return t === "" ? NaN : Number(t);
}
