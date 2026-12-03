"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { solscanTx } from "@/lib/config";
import { duration } from "@/lib/format";
import { PHASE_LABEL, type Phase } from "@/lib/markets";
import type { TxState } from "@/lib/trade";
import { Badge } from "./ui";

export function PhaseBadge({ phase }: { phase: Phase }) {
  const tone = phase === "open" ? "amber" : phase === "fallback" ? "bad" : phase === "settled" ? "good" : "muted";
  return (
    <Badge tone={tone}>
      {phase === "open" || phase === "observing" ? <span className="live-dot size-1 rounded-full bg-current" /> : null}
      {PHASE_LABEL[phase]}
    </Badge>
  );
}

export function TimeLeft({ to, now, ended = "ended" }: { to: number; now: number; ended?: string }) {
  if (!now) return <span className="num text-muted">—</span>;
  const left = to - now;
  return <span className="num">{left > 0 ? duration(left) : ended}</span>;
}

/** The exact settlement rule, shown next to every buy button. */
export function RuleBox({ rule, proofHref }: { rule: string; proofHref?: string }) {
  return (
    <div className="space-y-2 border-l-2 border-amber/60 pl-3">
      <p className="eyebrow">Settlement rule</p>
      <p className="text-[13px] leading-relaxed text-fg/85">{rule}</p>
      {proofHref ? (
        <Link href={proofHref} className="inline-block text-xs text-muted underline underline-offset-4 hover:text-amber">
          See the proof page
        </Link>
      ) : null}
    </div>
  );
}

export function QuoteAge({ ageMs, stale }: { ageMs: number; stale: boolean }) {
  if (!Number.isFinite(ageMs)) return <span className="num text-xs text-muted">quoting…</span>;
  return (
    <span className={`num text-xs ${stale ? "text-amber" : "text-muted"}`}>
      {stale ? "refreshing quote…" : `quote ${Math.max(0, Math.floor(ageMs / 1000))}s old`}
    </span>
  );
}

export function TxNote({
  state,
  onRequote,
  onRecover,
}: {
  state: TxState;
  onRequote?: () => void;
  onRecover?: () => void;
}): ReactNode {
  switch (state.kind) {
    case "idle":
      return null;
    case "pending":
      return <p className="text-sm text-muted">{state.label}: signing and sending…</p>;
    case "uncertain":
      return (
        <div className="space-y-1 text-sm text-amber">
          <p>Transaction submitted; confirmation is unknown. Check its status before retrying.</p>
          <p>
            <a
              href={solscanTx(state.submission.signature)}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-4"
            >
              View transaction
            </a>
            {onRecover ? (
              <button type="button" onClick={onRecover} className="ml-3 underline underline-offset-4">
                Check status
              </button>
            ) : null}
          </p>
        </div>
      );
    case "done":
      return (
        <p className="text-sm text-good">
          {state.label} confirmed.{" "}
          <a href={solscanTx(state.sig)} target="_blank" rel="noreferrer" className="underline underline-offset-4">
            View transaction
          </a>
        </p>
      );
    case "slippage":
      return (
        <p className="text-sm text-amber">
          The price moved past your slippage limit, nothing was spent. The quote above is fresh: review it and
          confirm again.{" "}
          {onRequote ? (
            <button type="button" onClick={onRequote} className="underline underline-offset-4">
              Re-quote now
            </button>
          ) : null}
        </p>
      );
    case "error":
      return <p className="text-sm text-bad">{state.msg}</p>;
  }
}
