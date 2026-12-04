import Link from "next/link";
import { Badge, Eyebrow, PageHead, SectionHead } from "@/components/ui";
import { GITHUB_URL, IS_MAINNET } from "@/lib/config";

export const metadata = {
  title: "About · Strike",
  description:
    "Why prediction-market resolution needs a program, and what Strike provides: Pyth median settlement for pm-AMM, daily price markets, proof pages and open tooling.",
};

const PROBLEMS = [
  {
    n: "01",
    t: "One key decides the outcome",
    d: "pm-AMM's resolve_market is admin-only. The market creator decides who won, so a market is only as neutral as the person holding that key.",
  },
  {
    n: "02",
    t: "Leverage has a liquidation price",
    d: "A perp or a loan loop defends a mark with your margin. A thin weekend print, or a price the underlying market never traded, can close the position.",
  },
  {
    n: "03",
    t: "Settlement is hard to check",
    d: "If the rule, the inputs and the result are not published together, you cannot tell a correct resolution from a convenient one.",
  },
];

const SERVICES = [
  {
    t: "Settlement engine",
    d: "A program records fully verified Pyth updates into fixed buckets after trading closes, takes the lower median, and resolves pm-AMM by CPI.",
  },
  {
    t: "Daily price markets",
    d: "SOL, ETH and BTC markets with a fixed strike and expiry. Buy YES or NO at live pm-AMM odds. Maximum loss is the premium.",
  },
  {
    t: "Proof on every market",
    d: "Each settled market has a page listing every bucket, its price and publish time, the median, the verdict and pm-AMM's own result.",
  },
  {
    t: "Open tooling",
    d: "The Anchor program, TypeScript SDK, keeper and LiteSVM test suite are open source under MIT, so anyone can audit or run them.",
  },
];

const STEPS = [
  { n: "01", t: "Create", d: "A keeper creates a pm-AMM market whose authority is the Strike PDA, then seeds liquidity." },
  { n: "02", t: "Trade", d: "Users buy YES or NO at live odds. pm-AMM blocks swaps at the market's end time." },
  { n: "03", t: "Observe", d: "For 30 minutes, anyone can post a fully verified Pyth update into one of 15 two-minute buckets." },
  { n: "04", t: "Settle", d: "The lower median decides YES or NO. settle() resolves pm-AMM; no human types an outcome." },
];

/** 15 buckets, the lower median marked. A diagram of the rule, not market data. */
function MedianDiagram() {
  const bars = [42, 55, 48, 66, 71, 63, 78, 84, 80, 88, 92, 86, 94, 97, 90];
  const median = 84;
  return (
    <figure className="border border-line p-5">
      <div className="flex h-40 items-end gap-[3px]" aria-hidden>
        {bars.map((h, i) => (
          <span
            key={i}
            style={{ height: `${h}%` }}
            className={`flex-1 ${bars[i] === median ? "bg-fg" : "bg-fg/15"}`}
          />
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-line pt-2.5">
        <figcaption className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">15 buckets</figcaption>
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-fg">lower median</span>
      </div>
    </figure>
  );
}

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-20">
      <PageHead eyebrow="About Strike" title={<>Resolution should not be a judgment call.</>}>
        Strike is an open-source Pyth settlement engine for pm-AMM on Solana. It replaces the market creator&apos;s
        resolution key with a program that computes the outcome from on-chain data, then publishes the proof. On top of
        that engine it runs daily SOL, ETH and BTC price markets.
      </PageHead>

      <section>
        <SectionHead eyebrow="The problem" title="Prediction markets live or die on resolution.">
          A market is only as credible as the answer to one question: who decides, and can you check it?
        </SectionHead>
        <div className="grid gap-x-10 gap-y-10 md:grid-cols-3">
          {PROBLEMS.map((p) => (
            <div key={p.n} className="border-t border-line pt-5">
              <p className="num text-[11px] tracking-[0.16em] text-muted">{p.n}</p>
              <h3 className="mt-3 font-display text-[19px] font-medium tracking-tight">{p.t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{p.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section>
        <SectionHead eyebrow="What Strike provides" title="A settlement layer, not a promise.">
          Four pieces that fit together: the program, the markets, the proof and the tooling.
        </SectionHead>
        <div className="grid sm:grid-cols-2">
          {SERVICES.map((s, i) => (
            <div
              key={s.t}
              className={`border-t border-line py-6 sm:py-7 ${i % 2 === 0 ? "sm:pr-8" : "sm:border-l sm:border-line sm:pl-8"}`}
            >
              <h3 className="font-display text-[19px] font-medium tracking-tight">{s.t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section>
        <SectionHead eyebrow="How it works" title="Trade, observe, median, settle.">
          The whole rule is four steps, and every input is on-chain.
        </SectionHead>
        <div className="grid gap-10 lg:grid-cols-[1.35fr_0.65fr] lg:items-center lg:gap-12">
          <ol className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {STEPS.map((s) => (
              <li key={s.n} className="border-t border-line pt-5">
                <p className="num text-[11px] tracking-[0.16em] text-muted">{s.n}</p>
                <p className="mt-3 font-display text-[19px] font-medium tracking-tight">{s.t}</p>
                <p className="mt-2 text-sm leading-relaxed text-muted">{s.d}</p>
              </li>
            ))}
          </ol>
          <MedianDiagram />
        </div>
      </section>

      <section>
        <SectionHead eyebrow="Who it is for" title="Two ways to use the same rule." />
        <div className="grid gap-10 sm:grid-cols-2 sm:gap-12">
          <div className="border-t border-line pt-5">
            <Badge tone="amber">Hedge</Badge>
            <h3 className="mt-3 font-display text-[19px] font-medium tracking-tight">A floor for a leveraged position</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              If your SOL long liquidates at $68, buy YES on the strike just above it. Pay the premium; if SOL settles
              below the strike, the market pays a fixed amount. It does not track intraday wicks and it is not
              insurance.
            </p>
            <Link
              href="/hedge"
              className="mt-4 inline-block text-[13px] underline decoration-line-strong underline-offset-4 hover:decoration-fg"
            >
              Open the hedge tool →
            </Link>
          </div>
          <div className="border-t border-line pt-5">
            <Badge tone="blue">Trade</Badge>
            <h3 className="mt-3 font-display text-[19px] font-medium tracking-tight">A binary market with a public rule</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              &ldquo;Will SOL close below $72.25 today?&rdquo; is a normal binary question. The difference is that the
              rule, the prices and the median are all on-chain, and anyone can recompute the verdict from the proof
              page.
            </p>
            <Link
              href="/markets"
              className="mt-4 inline-block text-[13px] underline decoration-line-strong underline-offset-4 hover:decoration-fg"
            >
              Browse markets →
            </Link>
          </div>
        </div>
      </section>

      <section className="border-t border-line pt-8">
        <Eyebrow>Status</Eyebrow>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted">
          {IS_MAINNET
            ? "The app is on mainnet-beta. Markets appear once the keeper creates the first series; until then the board is empty. This is experimental software."
            : "The app is on devnet with test money. Mainnet is staged but not launched."}
        </p>
        <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
          Strike pays a fixed amount if a price condition holds at a stated time. It is not insurance, it does not
          reimburse losses, and it does not track intraday wicks. Read the{" "}
          <Link href="/risk" className="underline decoration-line-strong underline-offset-4 hover:decoration-fg">
            risk disclosure
          </Link>
          .
        </p>
        <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[13px]">
          <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="underline decoration-line-strong underline-offset-4 hover:decoration-fg">
            Source on GitHub
          </a>
          <Link href="/risk" className="text-muted underline decoration-line-strong underline-offset-4 hover:text-fg">
            Risk
          </Link>
          <Link href="/terms" className="text-muted underline decoration-line-strong underline-offset-4 hover:text-fg">
            Terms
          </Link>
          <Link href="/privacy" className="text-muted underline decoration-line-strong underline-offset-4 hover:text-fg">
            Privacy
          </Link>
        </div>
      </section>
    </div>
  );
}
