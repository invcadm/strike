import Link from "next/link";
import { IsoStack } from "@/components/iso-stack";
import { Badge, Eyebrow, PageHead, Panel, SectionHead } from "@/components/ui";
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

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-16">
      <PageHead eyebrow="About Strike" title="Resolution should not be a judgment call.">
        Strike is an open-source Pyth settlement engine for pm-AMM on Solana. It replaces the market
        creator&apos;s resolution key with a program that computes the outcome from on-chain data, then
        publishes the proof. On top of that engine it runs daily SOL, ETH and BTC price markets.
      </PageHead>

      <section>
        <SectionHead eyebrow="The problem" title="Prediction markets live or die on resolution.">
          A market is only as credible as the answer to one question: who decides, and can you check it?
        </SectionHead>
        <div className="grid gap-px overflow-hidden rounded border border-line bg-line md:grid-cols-3">
          {PROBLEMS.map((p) => (
            <div key={p.n} className="space-y-3 bg-panel p-5">
              <p className="num text-sm text-amber">{p.n}</p>
              <h3 className="font-display text-lg font-medium">{p.t}</h3>
              <p className="text-sm leading-relaxed text-muted">{p.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section>
        <SectionHead eyebrow="What Strike provides" title="A settlement layer, not a promise.">
          Four pieces that fit together: the program, the markets, the proof and the tooling.
        </SectionHead>
        <div className="grid gap-3 sm:grid-cols-2">
          {SERVICES.map((s) => (
            <Panel key={s.t} className="p-5">
              <h3 className="font-display text-lg font-medium">{s.t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{s.d}</p>
            </Panel>
          ))}
        </div>
      </section>

      <section>
        <SectionHead eyebrow="How it works" title="Trade, observe, median, settle.">
          The whole rule is four steps, and every input is on-chain.
        </SectionHead>
        <div className="grid gap-8 lg:grid-cols-[1.35fr_0.65fr] lg:items-center">
          <ol className="grid gap-px overflow-hidden rounded border border-line bg-line sm:grid-cols-2">
            {STEPS.map((s) => (
              <li key={s.n} className="space-y-3 bg-panel p-5">
                <p className="num text-sm text-amber">{s.n}</p>
                <p className="font-display text-lg font-medium">{s.t}</p>
                <p className="text-sm leading-relaxed text-muted">{s.d}</p>
              </li>
            ))}
          </ol>
          <div className="hidden lg:block">
            <IsoStack />
            <p className="eyebrow text-center">15 buckets → lower median</p>
          </div>
        </div>
      </section>

      <section>
        <SectionHead eyebrow="Who it is for" title="Two ways to use the same rule." />
        <div className="grid gap-3 sm:grid-cols-2">
          <Panel className="p-5">
            <Badge tone="amber">Hedge</Badge>
            <h3 className="mt-3 font-display text-lg font-medium">A floor for a leveraged position</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              If your SOL long liquidates at $68, buy YES on the strike just above it. Pay the premium;
              if SOL settles below the strike, the market pays a fixed amount. It does not track intraday
              wicks and it is not insurance.
            </p>
            <Link href="/hedge" className="mt-4 inline-block text-sm text-fg underline decoration-line-strong underline-offset-4 hover:text-amber">
              Open the hedge tool
            </Link>
          </Panel>
          <Panel className="p-5">
            <Badge tone="blue">Trade</Badge>
            <h3 className="mt-3 font-display text-lg font-medium">A binary market with a public rule</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              &ldquo;Will SOL close below $72.25 today?&rdquo; is a normal binary question. The difference is
              that the rule, the prices and the median are all on-chain, and anyone can recompute the
              verdict from the proof page.
            </p>
            <Link href="/markets" className="mt-4 inline-block text-sm text-fg underline decoration-line-strong underline-offset-4 hover:text-amber">
              Browse markets
            </Link>
          </Panel>
        </div>
      </section>

      <section className="rounded border border-line bg-panel p-5 sm:p-6">
        <Eyebrow>Status</Eyebrow>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">
          {IS_MAINNET
            ? "The app is on mainnet-beta. Markets appear once the keeper creates the first series; until then the board is empty. This is experimental software."
            : "The app is on devnet with test money. Mainnet is staged but not launched."}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Strike pays a fixed amount if a price condition holds at a stated time. It is not insurance, it
          does not reimburse losses, and it does not track intraday wicks. Read the{" "}
          <Link href="/risk" className="text-fg underline decoration-line-strong underline-offset-4 hover:text-amber">
            risk disclosure
          </Link>
          .
        </p>
        <div className="mt-4 flex flex-wrap gap-4 text-sm">
          <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="text-fg underline decoration-line-strong underline-offset-4 hover:text-amber">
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