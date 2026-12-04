"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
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
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [path]);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open]);

  const isActive = (href: string) => path === href || path.startsWith(`${href}/`);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-ink/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:h-16 sm:gap-4 sm:px-6">
        <Link href="/" aria-label="Strike home" className="shrink-0">
          <Wordmark />
        </Link>

        <nav aria-label="Site" className="ml-4 hidden items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={isActive(l.href) ? "page" : undefined}
              className={`relative px-2.5 py-2 text-[13px] transition-colors ${
                isActive(l.href) ? "text-fg" : "text-muted hover:text-fg"
              }`}
            >
              {l.label}
              <span
                className={`absolute inset-x-2.5 -bottom-px h-px transition-colors ${
                  isActive(l.href) ? "bg-fg" : "bg-transparent"
                }`}
              />
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <div className="hidden sm:block">
            <ThemeToggle />
          </div>
          <WalletChip />
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            className="-mr-1 flex size-9 items-center justify-center rounded-[var(--radius-control)] border border-line-strong text-fg md:hidden"
          >
            <span className="relative block h-2.5 w-4" aria-hidden>
              <span
                className={`absolute left-0 h-px w-4 bg-current transition-transform duration-200 ${
                  open ? "top-1 rotate-45" : "top-0"
                }`}
              />
              <span
                className={`absolute left-0 h-px w-4 bg-current transition-transform duration-200 ${
                  open ? "top-1 -rotate-45" : "top-2"
                }`}
              />
            </span>
          </button>
        </div>
      </div>

      {open ? (
        <div id="mobile-nav" className="border-t border-line bg-ink md:hidden">
          <nav aria-label="Site (mobile)" className="mx-auto max-w-6xl px-4 py-3">
            <ul>
              {LINKS.map((l, i) => (
                <li key={l.href} className="border-b border-line last:border-0">
                  <Link
                    href={l.href}
                    aria-current={isActive(l.href) ? "page" : undefined}
                    className="flex items-baseline gap-4 py-3.5"
                  >
                    <span className="num text-[10px] text-dim">0{i + 1}</span>
                    <span
                      className={`display text-[26px] ${isActive(l.href) ? "text-fg" : "text-muted"}`}
                    >
                      {l.label}
                    </span>
                    {isActive(l.href) ? <span className="ml-auto size-1.5 rounded-full bg-fg" /> : null}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between gap-4 py-4">
              <span className="eyebrow">Theme</span>
              <ThemeToggle />
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
