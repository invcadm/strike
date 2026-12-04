import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";

/** The one raised surface: paper, hairline border, layered shadow. */
export function Sheet({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`sheet ${className}`}>{children}</div>;
}

export function Eyebrow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`eyebrow ${className}`}>{children}</p>;
}

export function PageHead({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="mb-10 space-y-5 sm:mb-14">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h1 className="display text-[clamp(2.1rem,6vw,3.6rem)]">{title}</h1>
      {children ? (
        <div className="max-w-2xl text-[15px] leading-relaxed text-muted sm:text-base">{children}</div>
      ) : null}
    </header>
  );
}

export function SectionHead({
  eyebrow,
  title,
  children,
  action,
}: {
  eyebrow?: string;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="max-w-2xl space-y-3">
        {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
        <h2 className="display text-[clamp(1.5rem,3.6vw,2.25rem)]">{title}</h2>
        {children ? <p className="text-sm leading-relaxed text-muted sm:text-[15px]">{children}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  accent = false,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  accent?: boolean;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <p className="eyebrow">{label}</p>
      <p className={`num truncate text-[19px] leading-none sm:text-[23px] ${accent ? "text-fg" : "text-fg/90"}`}>
        {value}
      </p>
      {sub ? <p className="num truncate text-[11px] text-muted">{sub}</p> : null}
    </div>
  );
}

/** label ........ value row, used by quote blocks. */
export function Row({ label, value, strong = false }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line/70 py-2 last:border-0">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className={`num text-right text-[13px] ${strong ? "text-fg" : "text-fg/80"}`}>{value}</dd>
    </div>
  );
}

type Tone = "amber" | "muted" | "good" | "bad" | "no" | "blue";
const TONES: Record<Tone, string> = {
  amber: "chip amber",
  muted: "chip",
  good: "chip green",
  bad: "chip red",
  no: "chip blue",
  blue: "chip blue",
};

export function Badge({ children, tone = "muted" }: { children: ReactNode; tone?: Tone }) {
  return <span className={TONES[tone]}>{children}</span>;
}

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "quiet" }) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] px-4 py-2.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-35";
  const v = {
    primary: "lift bg-fg text-contrast",
    ghost: "border border-line-strong text-fg hover:border-fg",
    quiet: "text-muted hover:text-fg",
  }[variant];
  return <button {...props} className={`${base} ${v} ${className}`} />;
}

export function Field({
  label,
  hint,
  suffix,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; suffix?: string }) {
  return (
    <label className="block space-y-2">
      <span className="eyebrow block">{label}</span>
      <span className="flex items-center rounded-[var(--radius-control)] border border-line bg-transparent transition-colors focus-within:border-fg">
        <input
          inputMode="decimal"
          autoComplete="off"
          {...props}
          className="num w-full min-w-0 bg-transparent px-3 py-2.5 text-[15px] text-fg placeholder:text-dim focus:outline-none"
        />
        {suffix ? <span className="num shrink-0 pr-3 text-[11px] uppercase tracking-wider text-muted">{suffix}</span> : null}
      </span>
      {hint ? <span className="block text-[11px] leading-relaxed text-muted">{hint}</span> : null}
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  disabled = false,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; disabled?: boolean; note?: string }[];
  label: string;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-2">
      <span className="eyebrow block">{label}</span>
      <div
        role="radiogroup"
        aria-label={label}
        className="grid auto-cols-fr grid-flow-col border border-line"
      >
        {options.map((o, i) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            disabled={disabled || o.disabled}
            onClick={() => onChange(o.value)}
            className={`min-h-[40px] px-3 py-2.5 text-[13px] transition-colors disabled:cursor-not-allowed ${
              i > 0 ? "border-l border-line" : ""
            } ${
              value === o.value ? "bg-fg text-contrast" : "text-muted hover:text-fg"
            } disabled:text-dim disabled:hover:text-dim`}
          >
            {o.label}
            {o.note ? (
              <span className="ml-1.5 font-mono text-[9px] uppercase tracking-[0.12em] opacity-60">{o.note}</span>
            ) : null}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="border border-dashed border-line-strong px-6 py-14 text-center">
      <p className="display text-2xl">{title}</p>
      {children ? <div className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted">{children}</div> : null}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse bg-raise ${className}`} />;
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p className="border-l-2 border-bad bg-bad/5 px-3 py-2 text-sm text-bad">{children}</p>
  );
}

export function ExtLink({ href, children, className = "" }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={`underline decoration-line-strong underline-offset-4 hover:text-fg hover:decoration-fg ${className}`}
    >
      {children}
    </a>
  );
}

/** Inline arrow link used across sections. */
export function ArrowLink({
  href,
  children,
  className = "",
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={`group inline-flex items-center gap-2 text-[13px] text-fg underline-offset-4 hover:underline ${className}`}
    >
      {children}
      <span aria-hidden className="transition-transform duration-200 group-hover:translate-x-1">
        →
      </span>
    </Link>
  );
}
