"use client";
import Link from "next/link";
import { PhaseBadge, RuleBox, TimeLeft } from "@/components/bits";
import { LivePrice } from "@/components/live-price";
import { useMarket } from "@/components/providers";
import { TradePanel } from "@/components/trade-panel";
import { Empty, ErrorNote, Eyebrow, ExtLink, Sheet, Skeleton, Stat } from "@/components/ui";
import { solscanAccount, IS_MAINNET } from "@/lib/config";
import { pct, usd } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { impliedYes, isTradable, phaseOf, ruleText, strikeLabel, utcStamp, winnerOf } from "@/lib/markets";
import { fromFixedRaw } from "@strike/sdk";

export function MarketDetail({ id }: { id: string }) {
  const { market: m, loading, error } = useMarket(id);
  const now = useNow();

  if (!m) {
    if (loading) return <Skeleton className="h-96" />;
    return (
      <div className="space-y-4">
        {error ? <ErrorNote>Could not load markets: {error}</ErrorNote> : null}
        <Empty title="Market not found">
          No Strike market settles pm-AMM market <span className="num break-all">{id}</span>.{" "}
          <Link href="/markets" className="underline underline-offset-4">
            Back to markets
          </Link>
        </Empty>
      </div>
    );
  }

  const phase = now ? phaseOf(m, now) : "open";
  const yes = now ? impliedYes(m, now) : null;
  const cmp = m.strike.direction === 0 ? "below" : "above";
  const winner = winnerOf(m);

  return (
    <div className="space-y-12">
      <header className="space-y-5">
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/markets" className="eyebrow transition-colors hover:text-fg">
            Markets /
          </Link>
          <PhaseBadge phase={phase} />
        </div>
        <h1 className="display text-[clamp(2rem,6vw,3.4rem)]">
          {m.asset} closes {cmp} <span className="num">${strikeLabel(m)}</span>
        </h1>
        <p className="num text-[11px] text-muted">{m.name}</p>
      </header>

      <div className="grid grid-cols-2 gap-x-6 gap-y-8 border-y border-line py-6 sm:grid-cols-4">
        <Stat label="Implied YES" value={pct(yes)} accent />
        <Stat label="Trading ends" value={<TimeLeft to={m.tradingEndTs} now={now} ended="closed" />} sub={utcStamp(m.tradingEndTs)} />
        <Stat label="Settlement window" value={`${(m.strike.bucketSecs * m.strike.bucketCount) / 60} min`} sub={`${m.strike.bucketCount} × ${m.strike.bucketSecs}s`} />
        <Stat
          label="Result"
          value={winner === 1 ? "YES" : winner === 2 ? "NO" : "pending"}
          sub={m.strike.settlePrice ? `median ${usd(fromFixedRaw(m.strike.settlePrice, m.strike.strikeExpo))}` : undefined}
        />
      </div>

      <div className="grid gap-10 lg:grid-cols-[1fr_380px] lg:gap-12">
        <div className="order-2 space-y-10 lg:order-1">
          <section>
            <Eyebrow>Reference price</Eyebrow>
            <div className="mt-4">
              <LivePrice />
            </div>
          </section>

          <RuleBox rule={ruleText(m)} proofHref={`/proof/${m.key}`} />

          <section className="border-t border-line pt-5">
            <Eyebrow>Accounts</Eyebrow>
            <ul className="mt-3 space-y-2 text-[13px] text-muted">
              <li>
                <ExtLink href={solscanAccount(m.pmMarket)}>pm-AMM market</ExtLink>
              </li>
              <li>
                <ExtLink href={solscanAccount(m.strikeAddress)}>StrikeMarket (settlement state)</ExtLink>
              </li>
            </ul>
          </section>

          <p className="max-w-prose text-[13px] leading-relaxed text-muted">
            A YES token pays 1 {IS_MAINNET ? "USDC" : "USDC"} if the rule resolves YES and nothing otherwise; NO is the
            reverse. You can sell before trading ends at the pool price. This is a {IS_MAINNET ? "" : "devnet "}price
            market{IS_MAINNET ? "" : " with test money"}, not insurance.
          </p>
        </div>

        <Sheet className="order-1 h-fit p-5 lg:order-2 lg:sticky lg:top-24">
          {now && isTradable(m, now) ? (
            <TradePanel m={m} />
          ) : (
            <div className="space-y-4">
              <Eyebrow>Trading</Eyebrow>
              {phase === "observing" || phase === "awaiting" ? (
                <p className="text-[13px] leading-relaxed text-muted">
                  Trading has closed. Pyth prices are being recorded into buckets; the market settles from their median.
                </p>
              ) : phase === "settled" || phase === "fallback" ? (
                <p className="text-[13px] leading-relaxed text-muted">
                  Settled <span className="text-fg">{winner === 1 ? "YES" : "NO"}</span>. Holders of the winning side
                  can claim 1 USDC per token from the portfolio.
                </p>
              ) : (
                <p className="text-[13px] leading-relaxed text-muted">
                  This pool is not tradable right now (no liquidity loaded yet).
                </p>
              )}
              <div className="flex flex-wrap gap-4 border-t border-line pt-4 text-[13px]">
                <Link href={`/proof/${m.key}`} className="underline underline-offset-4">
                  Proof
                </Link>
                <Link href="/portfolio" className="text-muted underline underline-offset-4 hover:text-fg">
                  Portfolio
                </Link>
              </div>
            </div>
          )}
        </Sheet>
      </div>
    </div>
  );
}
