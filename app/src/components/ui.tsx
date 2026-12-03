import type { ButtonHTMLAttributes, ReactNode } from "react";

/** Thin-ruled card, 4px radius — the reference site's `.card`. */
export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded border border-line bg-panel ${className}`}>{children}</section>;
}

/** Four corner ticks, used on hero/feature blocks. */
export function TickFrame({ children, className = "" }: { children: ReactNode; className?: string }) {
  const tick = "pointer-events-none absolute size-2.5 border-amber/70";
  return (
    <div className={`relative ${className}`}>
      <span className={`${tick} -left-px -top-px border-l border-t`} aria-hidden />
      <span className={`${tick} -right-px -top-px border-r border-t`} aria-hidden />
      <span className={`${tick} -bottom-px -left-px border-b border-l`} aria-hidden />
      <span className={`${tick} -bottom-px -right-px border-b border-r`} aria-hidden />
      {children}
    </div>
  );
}

export function Eyebrow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`eyebrow ${className}`}>{children}</p>;
}

export function PageHead({ eyebrow, title, children }: { eyebrow: string; title: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-8 space-y-3 sm:mb-10">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h1 className="display text-4xl sm:text-5xl">{title}</h1>
      {children ? <div className="max-w-2xl text-[15px] leading-relaxed text-muted">{children}</div> : null}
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
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl space-y-2">
        {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
        <h2 className="text-2xl sm:text-3xl">{title}</h2>
        {children ? <p className="text-sm leading-relaxed text-muted">{children}</p> : null}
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
    <div className="min-w-0 space-y-1">
      <p className="eyebrow">{label}</p>
      <p className={`num truncate text-xl sm:text-2xl ${accent ? "text-amber" : "text-fg"}`}>{value}</p>
      {sub ? <p className="num text-xs text-muted">{sub}</p> : null}
    </div>
  );
}

/** label ........ value row, used by quote blocks. */
export function Row({ label, value, strong = false }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line/60 py-1.5 last:border-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={`num text-right text-sm ${strong ? "text-fg" : "text-fg/85"}`}>{value}</dd>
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
    "inline-flex items-center justify-center gap-2 rounded px-4 py-2.5 text-sm font-medium transition-all disabled:cursor-not-allowed disabled:opacity-40";
  const v = {
    primary: "depth bg-amber text-ink hover:brightness-110",
    ghost: "border border-line-strong text-fg hover:border-amber hover:text-amber",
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
    <label className="block space-y-1.5">
      <span className="eyebrow block">{label}</span>
      <span className="flex items-center rounded border border-line-strong bg-panel focus-within:border-amber">
        <input
          inputMode="decimal"
          autoComplete="off"
          {...props}
          className="num w-full min-w-0 bg-transparent px-3 py-2.5 text-base text-fg placeholder:text-dim focus:outline-none"
        />
        {suffix ? <span className="num pr-3 text-xs text-muted">{suffix}</span> : null}
      </span>
      {hint ? <span className="block text-xs text-muted">{hint}</span> : null}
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
    <div className="space-y-1.5">
      <span className="eyebrow block">{label}</span>
      <div
        role="radiogroup"
        aria-label={label}
        className="grid auto-cols-fr grid-flow-col gap-px overflow-hidden rounded border border-line-strong bg-line-strong"
      >
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            disabled={disabled || o.disabled}
            onClick={() => onChange(o.value)}
            className={`px-3 py-2 text-sm transition-colors disabled:cursor-not-allowed ${
              value === o.value ? "bg-raise text-amber" : "bg-panel text-muted hover:text-fg"
            } disabled:text-dim disabled:hover:text-dim`}
          >
            {o.label}
            {o.note ? <span className="ml-1.5 font-mono text-[10px] uppercase tracking-wider text-dim">{o.note}</span> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded border border-dashed border-line-strong px-6 py-12 text-center">
      <p className="font-display text-2xl">{title}</p>
      {children ? <div className="mx-auto mt-2 max-w-md text-sm text-muted">{children}</div> : null}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded bg-raise ${className}`} />;
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return <p className="rounded border border-bad/30 bg-bad/5 px-3 py-2 text-sm text-bad">{children}</p>;
}

export function ExtLink({ href, children, className = "" }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={`underline decoration-line-strong underline-offset-4 hover:text-amber hover:decoration-amber ${className}`}
    >
      {children}
    </a>
  );
}