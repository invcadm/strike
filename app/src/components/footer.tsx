import Link from "next/link";
import { COLLATERAL_MINT, GITHUB_URL, IS_MAINNET, PM_AMM_PROGRAM_ID, STRIKE_PROGRAM_ID, solscanAccount } from "@/lib/config";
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
      <ul className="mt-3 space-y-2 text-sm">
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
    <footer className="border-t border-line bg-panel">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 md:grid-cols-[1.5fr_1fr_1fr_1.4fr]">
          <div className="space-y-3">
            <Wordmark />
            <p className="max-w-xs text-sm leading-relaxed text-muted">
              An open-source Pyth settlement engine for pm-AMM. A market pays a fixed amount if its rule resolves YES,
              and nothing otherwise. Not insurance.
            </p>
            <p className="num text-[11px] uppercase tracking-[0.14em] text-dim">
              {IS_MAINNET ? "Mainnet beta" : "Devnet · test USDC"}
            </p>
          </div>

          <Col title="Product" links={PRODUCT} />
          <Col title="Read" links={READ} />

          <div className="space-y-3">
            <p className="eyebrow">Contracts</p>
            <dl className="space-y-2 text-xs">
              {ids.map((x) => (
                <div key={x.id} className="grid gap-0.5">
                  <dt className="text-dim">{x.label}</dt>
                  <dd>
                    <a href={solscanAccount(x.id)} className="num break-all text-muted hover:text-amber">
                      {x.id}
                    </a>
                  </dd>
                </div>
              ))}
            </dl>
            <a href={GITHUB_URL} className="inline-block text-sm text-muted underline-offset-4 hover:text-fg hover:underline">
              Source on GitHub
            </a>
          </div>
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
          <p className="num text-[11px] uppercase tracking-[0.14em] text-dim">© 2026 Strike · MIT</p>
          <nav aria-label="Legal" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-dim">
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