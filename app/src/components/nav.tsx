"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { WalletChip } from "./wallet-chip";

const LINKS = [
  { href: "/hedge", label: "Hedge" },
  { href: "/markets", label: "Markets" },
  { href: "/portfolio", label: "Portfolio" },
];

export function Wordmark() {
  return (
    <span className="flex items-center gap-2">
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden className="text-amber">
        <path d="M1 12h16" stroke="currentColor" strokeWidth="1.5" />
        <path d="M9 2v14" stroke="currentColor" strokeWidth="2.5" />
      </svg>
      <span className="font-mono text-sm font-medium tracking-[0.2em]">STRIKE</span>
    </span>
  );
}

export function Nav() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-ink/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" aria-label="Strike home" className="shrink-0">
          <Wordmark />
        </Link>
        <nav className="flex min-w-0 flex-1 items-center gap-0.5 sm:ml-6 sm:gap-1">
          {LINKS.map((l) => {
            const active = path === l.href || path.startsWith(`${l.href}/`);
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`rounded px-2 py-1.5 text-[13px] transition-colors sm:px-3 sm:text-sm ${
                  active ? "text-fg" : "text-muted hover:text-fg"
                }`}
              >
                {l.label}
                <span className={`mt-0.5 block h-px ${active ? "bg-amber" : "bg-transparent"}`} />
              </Link>
            );
          })}
        </nav>
        <WalletChip />
      </div>
    </header>
  );
}
