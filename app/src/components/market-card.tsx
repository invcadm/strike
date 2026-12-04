"use client";
import Link from "next/link";
import { useNow } from "@/lib/hooks";
import { duration, pct } from "@/lib/format";
import { type MarketView, impliedYes, phaseOf, strikeLabel } from "@/lib/markets";
import { PhaseBadge } from "./bits";
import { IS_MAINNET } from "@/lib/config";

export const NO_MARKETS = IS_MAINNET
  ? "No markets yet. The first mainnet series appears once the keeper is funded and live."
  : "No markets yet: the keeper creates the next series at 20:30 UTC";

/** One market as a printed ledger line — no box, no hover lift. */
export function MarketRow({ m }: { m: MarketView }) {
  const now = useNow();
  const phase = now ? phaseOf(m, now) : "open";
  const yes = now ? impliedYes(m, now) : null;
  const settled = phase === "settled" || phase === "fallback";
  const yesPct = Math.max(0, Math.min(1, yes ?? 0));
  const left = now ? (phase === "open" ? m.tradingEndTs - now : m.windowEndTs - now) : null;

  return (
    <Link
      href={`/markets/${m.key}`}
      className="group grid grid-cols-2 items-center gap-x-4 gap-y-3 border-t border-line py-4 transition-colors hover:border-fg/40 sm:grid-cols-[1.5fr_1fr_0.8fr_auto] sm:gap-x-8 sm:py-5"
    >
      <div className="col-span-2 min-w-0 sm:col-span-1">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
          {m.asset} closes {m.strike.direction === 0 ? "below" : "above"}
        </p>
        <p className="num mt-1.5 text-[28px] leading-none tracking-tight">${strikeLabel(m)}</p>
        <p className="num mt-1.5 truncate text-[11px] text-dim">{m.name}</p>
      </div>

      <div className="min-w-0">
        <p className="eyebrow">{settled ? "Result" : "Implied YES"}</p>
        <p className="num mt-1.5 text-[17px] leading-none">
          {settled ? (m.strike.winningSide === 1 ? "YES" : m.strike.winningSide === 2 ? "NO" : "—") : pct(yes)}
        </p>
        {!settled ? (
          <div className="meter mt-2 max-w-[7rem]">
            <span style={{ width: `${Math.round(yesPct * 100)}%` }} />
          </div>
        ) : null}
      </div>

      <div className="min-w-0">
        <p className="eyebrow">{phase === "open" ? "Closes in" : "Window"}</p>
        <p className="num mt-1.5 text-[17px] leading-none">
          {left != null ? (left > 0 ? duration(left) : "closed") : "—"}
        </p>
      </div>

      <div className="col-span-2 flex items-center justify-between gap-3 sm:col-span-1 sm:justify-end">
        <PhaseBadge phase={phase} />
        <span
          aria-hidden
          className="text-muted transition-transform duration-200 group-hover:translate-x-1 group-hover:text-fg"
        >
          →
        </span>
      </div>
    </Link>
  );
}
