import Link from "next/link";
import {
  COLLATERAL_MINT,
  GITHUB_URL,
  IS_MAINNET,
  PM_AMM_PROGRAM_ID,
  STRIKE_PROGRAM_ID,
  solscanAccount,
} from "@/lib/config";
import { Wordmark } from "./wordmark";

const ids = [
  { label: "Strike program", id: STRIKE_PROGRAM_ID.toBase58() },
  { label: "pm-AMM program", id: PM_AMM_PROGRAM_ID.toBase58() },
  { label: "USDC mint", id: COLLATERAL_MINT.toBase58() },
];

const PRODUCT = [
  { href: "/hedge", label: "Hedge" },
  { href: "/markets", label: "Markets" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/stats", label: "Settlement record" },
];

const READ = [
  { href: "/about", label: "About Strike" },
  { href: "/hedge", label: "How hedging works" },
  { href: "/risk", label: "Risk disclosure" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
];

function Col({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  return (
    <div>
      <p className="eyebrow">{title}</p>
      <ul className="mt-4 space-y-2.5 text-[13px]">
        {links.map((l) => (
          <li key={l.label}>
            <Link href={l.href} className="text-muted transition-colors hover:text-fg">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto max-w-6xl px-4 pb-10 pt-14 sm:px-6">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1.5fr]">
          <div className="space-y-4">
            <Wordmark />
            <p className="max-w-xs text-[13px] leading-relaxed text-muted">
              An open-source Pyth settlement engine for pm-AMM. A market pays a fixed amount if its rule resolves YES,
              and nothing otherwise. Not insurance.
            </p>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">
              {IS_MAINNET ? "Mainnet beta" : "Devnet · test USDC"}
            </p>
          </div>

          <Col title="Product" links={PRODUCT} />
          <Col title="Read" links={READ} />

          <div>
            <p className="eyebrow">Contracts</p>
            <dl className="mt-4 space-y-3">
              {ids.map((x) => (
                <div key={x.id}>
                  <dt className="text-[11px] text-dim">{x.label}</dt>
                  <dd>
                    <a
                      href={solscanAccount(x.id)}
                      className="num break-all text-[11px] leading-relaxed text-muted transition-colors hover:text-fg"
                    >
                      {x.id}
                    </a>
                  </dd>
                </div>
              ))}
            </dl>
            <a
              href={GITHUB_URL}
              className="mt-4 inline-block text-[13px] text-fg underline decoration-line-strong underline-offset-4 hover:decoration-fg"
            >
              Source on GitHub
            </a>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">© 2026 Strike · MIT</p>
          <nav aria-label="Legal" className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-dim">
            <span>Contracts can expire worthless. Not insurance.</span>
            <Link href="/risk" className="hover:text-fg">
              Risk
            </Link>
            <Link href="/privacy" className="hover:text-fg">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-fg">
              Terms
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
