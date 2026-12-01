"use client";
import Link from "next/link";
import { useNow } from "@/lib/hooks";
import { pct } from "@/lib/format";
import { type MarketView, impliedYes, phaseOf, strikeLabel } from "@/lib/markets";
import { PhaseBadge, TimeLeft } from "./bits";

export const NO_MARKETS = "No markets yet: the keeper creates the next series at 20:30 UTC";

export function MarketCard({ m }: { m: MarketView }) {
  const now = useNow();
  const phase = now ? phaseOf(m, now) : "open";
  const yes = now ? impliedYes(m, now) : null;
  const cmp = m.strike.direction === 0 ? "below" : "above";
  const settled = phase === "settled" || phase === "fallback";
  return (
    <Link
      href={`/markets/${m.key}`}
      className="group flex flex-col justify-between gap-5 rounded-md border border-line bg-panel p-4 transition-colors hover:border-amber/60"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">{m.asset ?? "?"} closes {cmp}</p>
          <p className="num mt-1 text-2xl">${strikeLabel(m)}</p>
        </div>
        <PhaseBadge phase={phase} />
      </div>
      <dl className="grid grid-cols-2 gap-3 border-t border-line pt-3">
        <div>
          <dt className="eyebrow">{settled ? "Result" : "Implied"}</dt>
          <dd className="num text-lg text-amber">
            {settled ? (m.strike.winningSide === 1 ? "YES" : m.strike.winningSide === 2 ? "NO" : "—") : pct(yes)}
          </dd>
        </div>
        <div>
          <dt className="eyebrow">{phase === "open" ? "Trading ends" : "Window ends"}</dt>
          <dd className="text-lg">
            <TimeLeft to={phase === "open" ? m.tradingEndTs : m.windowEndTs} now={now} ended="closed" />
          </dd>
        </div>
      </dl>
      <p className="num truncate text-[11px] text-dim group-hover:text-muted">{m.name}</p>
    </Link>
  );
}
