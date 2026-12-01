import Link from "next/link";
import { GITHUB_URL, MUSDC_MINT, PM_AMM_PROGRAM_ID, STRIKE_PROGRAM_ID, solscanAccount } from "@/lib/config";

const ids = [
  { label: "Strike program", id: STRIKE_PROGRAM_ID.toBase58() },
  { label: "pm-AMM program", id: PM_AMM_PROGRAM_ID.toBase58() },
  { label: "mUSDC mint", id: MUSDC_MINT.toBase58() },
];

export function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-[1fr_auto] sm:px-6">
        <div className="space-y-3">
          <p className="font-display text-2xl italic leading-none text-fg">Built on pm-AMM and Pyth.</p>
          <p className="max-w-md text-sm text-muted">
            Open-source settlement engine. Devnet only, test USDC, not insurance. A market pays a fixed amount if
            its settlement rule resolves YES, and nothing otherwise.
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <a href={GITHUB_URL} className="text-muted underline-offset-4 hover:text-fg hover:underline">
              GitHub
            </a>
            <Link href="/stats" className="text-muted underline-offset-4 hover:text-fg hover:underline">
              Stats
            </Link>
            <Link href="/markets" className="text-muted underline-offset-4 hover:text-fg hover:underline">
              Proofs
            </Link>
          </div>
        </div>
        <dl className="space-y-2 text-xs">
          {ids.map((x) => (
            <div key={x.id} className="grid gap-0.5">
              <dt className="eyebrow">{x.label}</dt>
              <dd>
                <a href={solscanAccount(x.id)} className="num break-all text-muted hover:text-amber">
                  {x.id}
                </a>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </footer>
  );
}
