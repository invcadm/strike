"use client";
import Link from "next/link";
import { HeroStack } from "@/components/hero-stack";
import { MarketRow, NO_MARKETS } from "@/components/market-card";
import { useMarkets } from "@/components/providers";
import { ArrowLink, Empty, ErrorNote, Eyebrow, SectionHead, Skeleton } from "@/components/ui";
import { useNow } from "@/lib/hooks";
import { phaseOf } from "@/lib/markets";

const FACTS = [
  { v: "15", l: "buckets per window" },
  { v: "120s", l: "per bucket" },
  { v: "12/15", l: "minimum filled" },
  { v: "0", l: "humans pick the winner" },
];

const STEPS = [
  {
    n: "01",
    t: "Trading closes",
    d: "Each market asks one question: does SOL settle below a strike? YES pays 1 USDC per token, NO pays nothing.",
  },
  {
    n: "02",
    t: "Pyth fills 15 buckets",
    d: "For 30 minutes, the earliest fully verified Pyth update in each two-minute bucket is written on-chain. Anyone can submit one.",
  },
  {
    n: "03",
    t: "The median resolves it",
    d: "The lower median of the filled buckets is compared to the strike, and the program resolves pm-AMM by CPI. No signature picks a side.",
  },
];

const COMPARE = [
  { k: "Maximum loss", perp: "Unbounded", limit: "Known", strike: "The premium" },
  { k: "Settlement source", perp: "Exchange mark", limit: "Your fill", strike: "Median of Pyth" },
  { k: "After hours", perp: "Synthetic mark", limit: "May not fill", strike: "30-minute window" },
  { k: "Liquidation", perp: "Yes", limit: "No", strike: "No" },
  { k: "Who picks the winner", perp: "The exchange", limit: "The market", strike: "The program" },
];

const RULE = `// strike::settle, once 12 of 15 buckets are filled
let median = lower_median(&prices, &filled_mask);
let yes    = match direction {
    Below => median < strike,
    Above => median > strike,
};
pm_amm::resolve_market(market, yes);`;

export default function Home() {
  const markets = useMarkets();
  const now = useNow();
  const open = (markets.data ?? []).filter((m) => now && phaseOf(m, now) === "open");
  const recent = (markets.data ?? []).filter((m) => now && phaseOf(m, now) !== "open").slice(-3).reverse();

  return (
    <div className="space-y-20 sm:space-y-28">
      {/* ── hero ─────────────────────────────────────────────────────── */}
      <section className="relative -mx-4 overflow-hidden px-4 pb-10 pt-10 sm:-mx-6 sm:px-6 sm:pb-16 sm:pt-14">
        <div className="grid-floor pointer-events-none absolute inset-0 -z-10 opacity-70" aria-hidden />
        <div className="grid items-center gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-8">
          <div>
            <p className="eyebrow">Pyth settlement · pm-AMM · Solana</p>
            <h1 className="display mt-5 text-[clamp(2.7rem,7.4vw,4.7rem)]">
              Settled by
              <br />
              the <span className="serif">median</span>,
              <br />
              not a key.
            </h1>
            <p className="mt-6 max-w-lg text-[15px] leading-relaxed text-muted sm:text-[17px]">
              <span className="text-fg">Your SOL long liquidates at $68.</span> Pay about $12 and collect $500 if SOL
              closes below $68 at 20:00 UTC. The result is computed from 15 Pyth buckets — no admin types the winner.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Link
                href="/hedge"
                className="lift inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-fg px-5 py-3 text-sm font-medium text-contrast"
              >
                Hedge a position
                <span aria-hidden>→</span>
              </Link>
              <Link
                href="/markets"
                className="inline-flex items-center rounded-[var(--radius-control)] border border-line-strong px-5 py-3 text-sm transition-colors hover:border-fg"
              >
                See open markets
              </Link>
              <ArrowLink href="/about">Read the rule</ArrowLink>
            </div>
            <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.16em] text-dim">
              Devnet · test USDC · not insurance
            </p>
          </div>

          <div className="w-full lg:max-w-[470px] lg:justify-self-end">
            <HeroStack />
          </div>
        </div>
      </section>

      {/* ── facts ────────────────────────────────────────────────────── */}
      <section className="grid grid-cols-2 gap-y-8 border-y border-line py-7 md:grid-cols-4 md:gap-y-0 md:divide-x md:divide-line">
        {FACTS.map((f) => (
          <div key={f.l} className="md:px-6 md:first:pl-0 md:last:pr-0">
            <p className="num text-[30px] leading-none tracking-tight sm:text-[34px]">{f.v}</p>
            <p className="mt-2 text-[11px] uppercase tracking-[0.1em] text-muted">{f.l}</p>
          </div>
        ))}
      </section>

      {/* ── open markets ─────────────────────────────────────────────── */}
      <section>
        <SectionHead
          eyebrow="Today"
          title="Open markets"
          action={<ArrowLink href="/markets">All markets</ArrowLink>}
        >
          Executable pm-AMM odds, refreshed every 15 seconds. Pick a strike to see the rule and the payout.
        </SectionHead>
        {markets.error && !markets.data ? <ErrorNote>Could not load markets: {markets.error}</ErrorNote> : null}
        {markets.loading && !markets.data ? (
          <div className="space-y-0">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-24 w-full" />
            ))}
          </div>
        ) : open.length ? (
          <div className="border-b border-line">
            {open.slice(0, 6).map((m) => (
              <MarketRow key={m.key} m={m} />
            ))}
          </div>
        ) : markets.data ? (
          <Empty title="Nothing open right now">{NO_MARKETS}.</Empty>
        ) : null}

        {recent.length ? (
          <div className="mt-8 flex flex-wrap items-baseline gap-x-6 gap-y-2">
            <Eyebrow className="shrink-0">Recently closed</Eyebrow>
            <ul className="flex flex-wrap gap-x-6 gap-y-2">
              {recent.map((m) => (
                <li key={m.key}>
                  <Link
                    href={`/proof/${m.key}`}
                    className="num text-[13px] text-muted underline decoration-line-strong underline-offset-4 transition-colors hover:text-fg"
                  >
                    {m.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {/* ── the rule ─────────────────────────────────────────────────── */}
      <section>
        <SectionHead eyebrow="Settlement" title="The outcome is computed, not chosen.">
          It settles on a 30-minute median, not on a single tick, so a mid-day wick does not trigger it and neither
          does one bad print at 20:00.
        </SectionHead>

        <ol className="grid gap-x-10 gap-y-10 md:grid-cols-3">
          {STEPS.map((s) => (
            <li key={s.n} className="border-t border-line pt-5">
              <p className="num text-[11px] tracking-[0.16em] text-muted">{s.n}</p>
              <p className="mt-3 font-display text-[19px] font-medium tracking-tight">{s.t}</p>
              <p className="mt-2 text-sm leading-relaxed text-muted">{s.d}</p>
            </li>
          ))}
        </ol>

        <figure className="mt-12 border border-line">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">programs/strike · settle</span>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">anchor · rust</span>
          </div>
          <pre className="overflow-x-auto p-4 font-mono text-[12px] leading-relaxed text-fg/85 sm:text-[13px]">
            <code>{RULE}</code>
          </pre>
        </figure>
      </section>

      {/* ── comparison ───────────────────────────────────────────────── */}
      <section>
        <SectionHead eyebrow="Compared" title="What you are actually buying.">
          A fixed payout against a median, not a leveraged position against a mark.
        </SectionHead>
        <div className="overflow-x-auto">
          <table className="table min-w-[560px]">
            <thead>
              <tr>
                <th />
                <th className="num">Perp</th>
                <th className="num">Limit order</th>
                <th className="num text-fg">Strike</th>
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

      {/* ── close ────────────────────────────────────────────────────── */}
      <section className="border-t border-line pt-12">
        <div className="grid items-end gap-8 md:grid-cols-[1.4fr_auto]">
          <div>
            <Eyebrow>Start</Eyebrow>
            <h2 className="display mt-4 text-[clamp(2rem,5vw,3.2rem)]">
              Read the rule.
              <br />
              Then <span className="serif">trade</span> it.
            </h2>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-muted">
              Every settled market has a proof page: each bucket, its price, the median, the verdict and pm-AMM&apos;s
              own result. Recompute it yourself.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/hedge"
              className="lift inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-fg px-5 py-3 text-sm font-medium text-contrast"
            >
              Hedge a position
            </Link>
            <Link
              href="/markets"
              className="inline-flex items-center rounded-[var(--radius-control)] border border-line-strong px-5 py-3 text-sm transition-colors hover:border-fg"
            >
              Browse markets
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
