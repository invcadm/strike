export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`flex items-baseline gap-1.5 ${className}`}>
      <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden className="translate-y-px text-amber">
        <path d="M1 13h16" stroke="currentColor" strokeWidth="1.4" />
        <path d="M9 1.5v15" stroke="currentColor" strokeWidth="2.2" />
      </svg>
      <span className="font-display text-[17px] font-semibold leading-none tracking-[-0.03em]">Strike</span>
      <span className="font-mono text-[10px] uppercase leading-none tracking-[0.18em] text-muted max-sm:hidden">
        finance
      </span>
    </span>
  );
}