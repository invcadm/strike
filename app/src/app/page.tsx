"use client";
import Link from "next/link";
import { LivePrice } from "@/components/live-price";
import { MarketCard, NO_MARKETS } from "@/components/market-card";
import { useMarkets } from "@/components/providers";
import { Empty, ErrorNote, Eyebrow, Panel, Skeleton } from "@/components/ui";
import { useNow } from "@/lib/hooks";
import { phaseOf } from "@/lib/markets";

const STEPS = [
  {
    n: "01",
    t: "Trading closes at 20:00 UTC",
    d: "Each daily market asks one question: does SOL settle below a strike? YES pays 1 mUSDC per token, NO pays nothing.",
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

export default function Home() {
  const markets = useMarkets();
  const now = useNow();
  const open = (markets.data ?? []).filter((m) => now && phaseOf(m, now) === "open");
  const recent = (markets.data ?? []).filter((m) => now && phaseOf(m, now) !== "open").slice(-3).reverse();

  return (
    <div className="space-y-20 sm:space-y-28">
      <section className="ruled -mx-4 grid gap-10 px-4 sm:-mx-6 sm:px-6 lg:grid-cols-[1.4fr_1fr] lg:items-end">
        <div className="space-y-7">
          <Eyebrow>Daily price markets · settled by Pyth · on pm-AMM</Eyebrow>
          <h1 className="font-display text-[2.75rem] leading-[0.98] tracking-tight sm:text-7xl">
            Hedge your liquidation level with a <em className="text-amber">daily price market</em>.
          </h1>
          <p className="max-w-xl text-base leading-relaxed text-muted sm:text-lg">
            <span className="text-fg">Your SOL long liquidates at $68.</span> Pay about $12, get $500 if SOL closes
            below $68 at 20:00 UTC. A fixed payout, settled from a median of Pyth prices. Prediction-market traders get
            the same markets with a rule you can audit.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/hedge"
              className="inline-flex items-center rounded bg-amber px-5 py-3 text-sm font-medium text-ink hover:bg-[#ffc14d]"
            >
              Hedge my position
            </Link>
            <Link
              href="/markets"
              className="inline-flex items-center rounded border border-line-strong px-5 py-3 text-sm hover:border-amber hover:text-amber"
            >
              Browse markets
            </Link>
          </div>
        </div>
        <Panel className="p-5 sm:p-6">
          <LivePrice />
        </Panel>
      </section>

      <section className="space-y-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <Eyebrow>Today</Eyebrow>
            <h2 className="mt-2 font-display text-3xl">Open markets</h2>
          </div>
          <Link href="/markets" className="text-sm text-muted hover:text-amber">
            All markets
          </Link>
        </div>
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
          <div className="space-y-2 pt-2">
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

      <section className="space-y-8">
        <div className="max-w-2xl space-y-3">
          <Eyebrow>Settlement</Eyebrow>
          <h2 className="font-display text-3xl sm:text-4xl">The outcome is computed, not chosen.</h2>
          <p className="text-muted">
            It settles on a 30-minute median, not on a single tick, so a mid-day wick does not trigger it and
            neither does one bad print at 20:00.
          </p>
        </div>
        <ol className="grid gap-px overflow-hidden rounded-md border border-line bg-line md:grid-cols-3">
          {STEPS.map((s) => (
            <li key={s.n} className="space-y-3 bg-ink p-5 sm:p-6">
              <p className="num text-sm text-amber">{s.n}</p>
              <p className="text-lg font-medium">{s.t}</p>
              <p className="text-sm leading-relaxed text-muted">{s.d}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
