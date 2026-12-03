"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./theme-toggle";
import { WalletChip } from "./wallet-chip";
import { Wordmark } from "./wordmark";

const LINKS = [
  { href: "/hedge", label: "Hedge" },
  { href: "/markets", label: "Markets" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/stats", label: "Stats" },
  { href: "/about", label: "About" },
];

export function Nav() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-ink/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Link href="/" aria-label="Strike home" className="shrink-0">
          <Wordmark />
        </Link>
        <nav
          aria-label="Site"
          className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] sm:ml-5 sm:gap-1"
        >
          {LINKS.map((l) => {
            const active = path === l.href || path.startsWith(`${l.href}/`);
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`shrink-0 rounded px-2 py-1.5 text-[13px] transition-colors sm:px-2.5 ${
                  active ? "text-fg" : "text-muted hover:text-fg"
                }`}
              >
                {l.label}
                <span className={`mt-0.5 block h-px ${active ? "bg-amber" : "bg-transparent"}`} />
              </Link>
            );
          })}
        </nav>
        <ThemeToggle />
        <WalletChip />
      </div>
    </header>
  );
}