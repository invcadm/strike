"use client";
import Link from "next/link";
import { LivePrice } from "@/components/live-price";
import { Tilt } from "@/components/tilt";
import { MarketCard, NO_MARKETS } from "@/components/market-card";
import { useMarkets } from "@/components/providers";
import { Empty, ErrorNote, Eyebrow, SectionHead, Skeleton, TickFrame } from "@/components/ui";
import { useNow } from "@/lib/hooks";
import { phaseOf, strikeLabel, impliedYes } from "@/lib/markets";
import { pct } from "@/lib/format";

const STEPS = [
  {
    n: "01",
    t: "Trading closes at 20:00 UTC",
    d: "Each daily market asks one question: does SOL settle below a strike? YES pays 1 USDC per token, NO pays nothing.",
  },
  {
    n: "02",
    t: "Pyth prices fill 15 buckets",
    d: "For 30 minutes, the earliest Pyth update in each 2-minute bucket is recorded on-chain. Anyone can submit them.",
  },
  {
    n: "03",
    t: "The median settles pm-AMM",
    d: "Strike takes the lower median of filled buckets, compares it to the strike and resolves the market. No human picks the outcome.",
  },
];

const FACTS = [
  { v: "15", l: "buckets per window" },
  { v: "120s", l: "per bucket" },
  { v: "12/15", l: "minimum filled" },
  { v: "0", l: "humans pick the winner" },
];

const COMPARE = [
  { k: "Maximum loss", perp: "Unbounded", limit: "Known", strike: "The premium" },
  { k: "Settlement source", perp: "Exchange mark", limit: "Your fill", strike: "Median of Pyth" },
  { k: "After hours", perp: "Synthetic mark", limit: "May not fill", strike: "30-min window" },
  { k: "Liquidation", perp: "Yes", limit: "No", strike: "No" },
  { k: "Who picks the winner", perp: "The exchange", limit: "The market", strike: "The program" },
];

export default function Home() {
  const markets = useMarkets();
  const now = useNow();
  const open = (markets.data ?? []).filter((m) => now && phaseOf(m, now) === "open");
  const recent = (markets.data ?? []).filter((m) => now && phaseOf(m, now) !== "open").slice(-3).reverse();

  return (
    <div className="space-y-20 sm:space-y-24">
      <section className="relative -mx-4 overflow-hidden border-b border-line px-4 py-12 sm:-mx-6 sm:px-6 sm:py-16">
        <div className="pixel pointer-events-none absolute inset-0 -z-10 opacity-40" aria-hidden />
        <div className="grid gap-10 lg:grid-cols-[1.3fr_0.7fr] lg:items-center">
          <div className="space-y-7">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="chip amber">Pyth settlement</span>
              <span className="chip">pm-AMM</span>
              <span className="chip blue">Solana</span>
            </div>
            <h1 className="display max-w-[18ch] text-[3rem] sm:text-[4.4rem]">
              Daily price markets, <span className="text-amber">settled by median</span>.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-muted sm:text-lg">
              <span className="text-fg">Your SOL long liquidates at $68.</span> Pay about $12, get $500 if SOL closes
              below $68 at 20:00 UTC. A fixed payout, settled from a median of Pyth prices. Prediction-market traders
              get the same markets with a rule you can audit.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <Link href="/hedge" className="depth inline-flex items-center rounded bg-amber px-5 py-3 text-sm font-medium text-ink transition hover:brightness-110">
                Hedge my position
              </Link>
              <Link href="/markets" className="inline-flex items-center rounded border border-line-strong px-5 py-3 text-sm transition hover:border-amber hover:text-amber">
                Browse markets
              </Link>
              <Link href="/about" className="px-2 py-3 text-sm text-muted underline decoration-line-strong underline-offset-4 transition-colors hover:text-fg">
                What is Strike?
              </Link>
            </div>
          </div>

          <Tilt className="w-full max-w-md justify-self-end rounded">
            <TickFrame className="rounded border border-line bg-panel p-5">
              <LivePrice />
            <div className="mt-5 border-t border-line pt-3">
              <div className="flex items-center justify-between">
                <Eyebrow>Open now</Eyebrow>
                <Link href="/markets" className="text-xs text-muted hover:text-amber">
                  All markets
                </Link>
              </div>
              {markets.loading && !markets.data ? (
                <Skeleton className="mt-3 h-16" />
              ) : open.length ? (
                <ul className="mt-2 divide-y divide-line">
                  {open.slice(0, 3).map((m) => (
                    <li key={m.key} className="flex items-center justify-between gap-3 py-2">
                      <Link href={`/markets/${m.key}`} className="num text-sm hover:text-amber">
                        {m.asset} {m.strike.direction === 0 ? "<" : ">"} ${strikeLabel(m)}
                      </Link>
                      <span className="num text-xs text-muted">{pct(now ? impliedYes(m, now) : null)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted">{NO_MARKETS}.</p>
              )}
            </div>
            </TickFrame>
          </Tilt>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-px overflow-hidden rounded border border-line bg-line md:grid-cols-4">
        {FACTS.map((f) => (
          <div key={f.l} className="bg-panel p-4 sm:p-5">
            <p className="num text-3xl text-amber sm:text-4xl">{f.v}</p>
            <p className="mt-1 text-xs text-muted">{f.l}</p>
          </div>
        ))}
      </section>

      <section>
        <SectionHead
          eyebrow="Today"
          title="Open markets"
          action={
            <Link href="/markets" className="text-sm text-muted hover:text-amber">
              All markets
            </Link>
          }
        >
          Executable pm-AMM odds, refreshed every 15 seconds. Pick a strike to see the rule and the payout.
        </SectionHead>
        {markets.error && !markets.data ? <ErrorNote>Could not load markets: {markets.error}</ErrorNote> : null}
        {markets.loading && !markets.data ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-44" />
            ))}
          </div>
        ) : open.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {open.slice(0, 8).map((m) => (
              <MarketCard key={m.key} m={m} />
            ))}
          </div>
        ) : markets.data ? (
          <Empty title="Nothing open right now">{NO_MARKETS}.</Empty>
        ) : null}
        {recent.length ? (
          <div className="mt-6 space-y-2">
            <Eyebrow>Recently closed</Eyebrow>
            <ul className="divide-y divide-line border-y border-line">
              {recent.map((m) => (
                <li key={m.key} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="num truncate text-muted">{m.name}</span>
                  <Link href={`/proof/${m.key}`} className="shrink-0 text-xs text-muted underline underline-offset-4 hover:text-amber">
                    Proof
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section>
        <SectionHead eyebrow="Settlement" title="The outcome is computed, not chosen.">
          It settles on a 30-minute median, not on a single tick, so a mid-day wick does not trigger it and neither
          does one bad print at 20:00.
        </SectionHead>
        <ol className="grid gap-px overflow-hidden rounded border border-line bg-line md:grid-cols-3">
          {STEPS.map((s) => (
            <li key={s.n} className="space-y-3 bg-panel p-5 sm:p-6">
              <p className="num text-sm text-amber">{s.n}</p>
              <p className="font-display text-lg font-medium">{s.t}</p>
              <p className="text-sm leading-relaxed text-muted">{s.d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section>
        <SectionHead eyebrow="Compared" title="What you are actually buying.">
          A fixed payout against a median, not a leveraged position against a mark.
        </SectionHead>
        <div className="overflow-x-auto rounded border border-line">
          <table className="table min-w-[640px]">
            <thead>
              <tr>
                <th />
                <th>Perp</th>
                <th>Limit order</th>
                <th className="text-amber">Strike</th>
              </tr>
            </thead>
            <tbody>
              {COMPARE.map((r) => (
                <tr key={r.k}>
                  <td className="text-muted">{r.k}</td>
                  <td className="num text-muted">{r.perp}</td>
                  <td className="num text-muted">{r.limit}</td>
                  <td className="num text-fg">{r.strike}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}