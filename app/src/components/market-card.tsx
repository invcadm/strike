"use client";
import Link from "next/link";
import { useNow } from "@/lib/hooks";
import { pct } from "@/lib/format";
import { type MarketView, impliedYes, phaseOf, strikeLabel } from "@/lib/markets";
import { PhaseBadge, TimeLeft } from "./bits";

import { IS_MAINNET } from "@/lib/config";

export const NO_MARKETS = IS_MAINNET
  ? "No markets yet. The first mainnet series appears once the keeper is funded and live."
  : "No markets yet: the keeper creates the next series at 20:30 UTC";

export function MarketCard({ m }: { m: MarketView }) {
  const now = useNow();
  const phase = now ? phaseOf(m, now) : "open";
  const yes = now ? impliedYes(m, now) : null;
  const cmp = m.strike.direction === 0 ? "below" : "above";
  const settled = phase === "settled" || phase === "fallback";
  const yesPct = Math.max(0, Math.min(1, yes ?? 0));

  return (
    <Link
      href={`/markets/${m.key}`}
      className="group flex flex-col justify-between gap-5 rounded border border-line bg-panel p-4 transition-colors hover:border-amber/60"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">
            {m.asset ?? "?"} closes {cmp}
          </p>
          <p className="num mt-1.5 text-3xl tracking-tight">${strikeLabel(m)}</p>
        </div>
        <PhaseBadge phase={phase} />
      </div>

      <div className="space-y-2">
        <div className="h-1 w-full overflow-hidden rounded-sm bg-raise">
          <div className="h-1 bg-amber transition-[width]" style={{ width: `${Math.round(yesPct * 100)}%` }} />
        </div>
        <dl className="grid grid-cols-2 gap-3">
          <div>
            <dt className="eyebrow">{settled ? "Result" : "Implied"}</dt>
            <dd className="num text-lg text-amber">
              {settled ? (m.strike.winningSide === 1 ? "YES" : m.strike.winningSide === 2 ? "NO" : "—") : pct(yes)}
            </dd>
          </div>
          <div className="text-right">
            <dt className="eyebrow">{phase === "open" ? "Trading ends" : "Window ends"}</dt>
            <dd className="text-lg">
              <TimeLeft to={phase === "open" ? m.tradingEndTs : m.windowEndTs} now={now} ended="closed" />
            </dd>
          </div>
        </dl>
      </div>

      <p className="num truncate border-t border-line pt-2.5 text-[11px] text-dim group-hover:text-muted">{m.name}</p>
    </Link>
  );
}