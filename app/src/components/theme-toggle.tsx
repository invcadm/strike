"use client";
import { useEffect, useState } from "react";

type Theme = "light" | "dark";

/** Migrates the old charcoal/white/black values to the two-theme model. */
function normalize(v: string | null): Theme | null {
  if (v === "light" || v === "white") return "light";
  if (v === "dark" || v === "charcoal" || v === "black") return "dark";
  return null;
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem("strike-theme");
    } catch {
      /* storage blocked: follow the OS */
    }
    const explicit = normalize(saved);
    const next = explicit ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    setTheme(next);
    if (explicit) document.documentElement.dataset.theme = explicit;
  }, []);

  const pick = (next: Theme) => {
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("strike-theme", next);
    } catch {
      /* ignore */
    }
    setTheme(next);
  };

  const item = (active: boolean) =>
    `inline-flex size-7 items-center justify-center rounded-sm transition-colors ${
      active ? "bg-raise text-fg" : "text-muted hover:text-fg"
    }`;

  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className="flex h-8 shrink-0 items-center gap-0.5 rounded border border-line-strong p-0.5"
    >
      <button
        type="button"
        role="radio"
        aria-checked={theme === "light"}
        aria-label="Light theme"
        title="Light theme"
        onClick={() => pick("light")}
        className={item(theme === "light")}
      >
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
          <circle cx="8" cy="8" r="3.1" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <path
            d="M8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3 3l1.1 1.1M11.9 11.9 13 13M13 3l-1.1 1.1M4.1 11.9 3 13"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </svg>
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={theme === "dark"}
        aria-label="Dark theme"
        title="Dark theme"
        onClick={() => pick("dark")}
        className={item(theme === "dark")}
      >
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
          <path
            d="M13.5 9.6A5.7 5.7 0 0 1 6.4 2.5a5.7 5.7 0 1 0 7.1 7.1Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </div>
  );
}