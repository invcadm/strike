"use client";
import Link from "next/link";
import { PhaseBadge, TimeLeft } from "@/components/bits";
import { NO_MARKETS } from "@/components/market-card";
import { useMarkets } from "@/components/providers";
import { Empty, ErrorNote, Eyebrow, PageHead, SectionHead, Skeleton } from "@/components/ui";
import { pct, usd } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { impliedYes, phaseOf, strikeLabel, utcStamp, winnerOf } from "@/lib/markets";
import { fromFixedRaw } from "@strike/sdk";

export default function MarketsPage() {
  const markets = useMarkets();
  const now = useNow();
  const all = markets.data ?? [];
  const live = all.filter((m) => now && ["open", "observing", "awaiting"].includes(phaseOf(m, now)));
  const settled = all
    .filter((m) => now && ["settled", "fallback"].includes(phaseOf(m, now)))
    .sort((a, b) => b.strike.settledAt - a.strike.settledAt)
    .slice(0, 20);

  return (
    <div className="space-y-14">
      <PageHead eyebrow="Markets" title="Daily strikes">
        Each market resolves YES if the settlement median of Pyth prices is past its strike at the close. Prices are
        live pm-AMM odds, refreshed every 15 seconds.
      </PageHead>

      {markets.error && !markets.data ? <ErrorNote>Could not load markets: {markets.error}</ErrorNote> : null}

      <section>
        <div className="mb-3 flex items-end justify-between gap-4">
          <div>
            <Eyebrow>Open and settling</Eyebrow>
            <p className="mt-1 text-xs text-muted">Executable odds, not a promise of a fill.</p>
          </div>
          <span className="num text-xs text-muted">{live.length} live</span>
        </div>

        {markets.loading && !markets.data ? (
          <Skeleton className="h-64" />
        ) : live.length ? (
          <div className="overflow-x-auto rounded border border-line">
            <table className="table min-w-[760px]">
              <thead>
                <tr>
                  <th>Market</th>
                  <th className="num">Strike</th>
                  <th>Implied YES</th>
                  <th className="num">Trading ends</th>
                  <th>Phase</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {live.map((m) => {
                  const phase = phaseOf(m, now);
                  const yes = now ? impliedYes(m, now) : null;
                  const width = Math.max(0, Math.min(1, yes ?? 0));
                  return (
                    <tr key={m.key}>
                      <td>
                        <Link href={`/markets/${m.key}`} className="font-medium hover:text-amber">
                          {m.asset} closes {m.strike.direction === 0 ? "below" : "above"}
                        </Link>
                        <div className="num mt-0.5 truncate text-[11px] text-dim">{m.name}</div>
                      </td>
                      <td className="num">${strikeLabel(m)}</td>
                      <td>
                        <div className="flex items-center gap-2">
                          <span className="h-1 w-24 overflow-hidden rounded-sm bg-raise">
                            <span className="block h-1 bg-amber" style={{ width: `${Math.round(width * 100)}%` }} />
                          </span>
                          <span className="num text-sm text-amber">{pct(yes)}</span>
                        </div>
                      </td>
                      <td className="num">
                        <TimeLeft to={phase === "open" ? m.tradingEndTs : m.windowEndTs} now={now} ended="closed" />
                      </td>
                      <td>
                        <PhaseBadge phase={phase} />
                      </td>
                      <td className="text-right">
                        <Link href={`/markets/${m.key}`} className="text-xs text-muted underline underline-offset-4 hover:text-amber">
                          Open
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : markets.data ? (
          <Empty title="No open markets">{NO_MARKETS}.</Empty>
        ) : null}
      </section>

      {settled.length ? (
        <section>
          <SectionHead eyebrow="History" title="Recently settled">
            Every row links to the proof page: buckets, median, verdict and pm-AMM&apos;s own result side by side.
          </SectionHead>
          <div className="overflow-x-auto rounded border border-line">
            <table className="table min-w-[720px]">
              <thead>
                <tr>
                  <th>Market</th>
                  <th className="num">Strike</th>
                  <th className="num">Median</th>
                  <th>Result</th>
                  <th className="num">Settled</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {settled.map((m) => {
                  const w = winnerOf(m);
                  return (
                    <tr key={m.key}>
                      <td>
                        <span className="num">
                          {m.asset} {m.strike.direction === 0 ? "<" : ">"}
                        </span>
                        <div className="num mt-0.5 truncate text-[11px] text-dim">{m.name}</div>
                      </td>
                      <td className="num">${strikeLabel(m)}</td>
                      <td className="num">
                        {m.strike.settlePrice ? usd(fromFixedRaw(m.strike.settlePrice, m.strike.strikeExpo)) : "—"}
                      </td>
                      <td>
                        <span className="num mr-2 text-amber">{w === 1 ? "YES" : w === 2 ? "NO" : "—"}</span>
                        <PhaseBadge phase={phaseOf(m, now)} />
                      </td>
                      <td className="num text-muted">{m.strike.settledAt ? utcStamp(m.strike.settledAt) : "—"}</td>
                      <td className="text-right">
                        <Link href={`/proof/${m.key}`} className="text-xs text-muted underline underline-offset-4 hover:text-amber">
                          Proof
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}