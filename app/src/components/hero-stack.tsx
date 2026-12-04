"use client";
import Link from "next/link";
import type { CSSProperties } from "react";
import { useMarkets, useSolPrice } from "@/components/providers";
import { duration, pct, usd } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { impliedYes, phaseOf, strikeLabel, winnerOf } from "@/lib/markets";
import { fromFixedRaw } from "@strike/sdk";

/**
 * Three plates floating on a perspective deck: a settled market, the live
 * Pyth price, and the next open strike. Everything on them is real account
 * data — the 3D is the frame, not the content.
 */
export function HeroStack() {
  const markets = useMarkets();
  const price = useSolPrice();
  const now = useNow();

  const all = markets.data ?? [];
  const open = all.find((m) => now > 0 && phaseOf(m, now) === "open") ?? null;
  const settled = [...all].reverse().find((m) => m.strike.status !== 0) ?? null;
  const d = price.data;

  const openLeft = open && now > 0 ? open.tradingEndTs - now : null;
  const openYes = open && now > 0 ? impliedYes(open, now) : null;
  const settledWinner = settled ? winnerOf(settled) : 0;

  return (
    <div className="relative select-none" aria-hidden>
      {/* Desktop: the full deck. */}
      <div className="stage relative hidden h-[440px] w-full max-w-[470px] lg:block">
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path className="thread" pathLength={1} d="M 25 19 C 50 30, 58 38, 69 49 S 46 70, 35 81" />
        </svg>

        <div className="deck absolute inset-0">
          {/* back — a settled market */}
          <article
            className="plate w-[232px] p-4"
            style={{ "--tx": "0px", "--ty": "0px", "--tz": "0px", "--rot": "-5deg", "--delay": "0s" } as CSSProperties}
          >
            <PlateHead label={settled ? "Settled" : "Settlement"} live={false} />
            {settled ? (
              <>
                <p className="num mt-3 text-[13px] text-muted">
                  {settled.asset} {settled.strike.direction === 0 ? "below" : "above"}
                </p>
                <p className="num mt-0.5 text-[26px] leading-none tracking-tight">${strikeLabel(settled)}</p>
                <dl className="mt-3 space-y-1.5 border-t border-line pt-2.5">
                  <PlateRow k="Median" v={settled.strike.settlePrice ? usd(fromFixedRaw(settled.strike.settlePrice, settled.strike.strikeExpo)) : "—"} />
                  <PlateRow
                    k="Result"
                    v={settledWinner === 1 ? "YES" : settledWinner === 2 ? "NO" : "—"}
                    strong
                  />
                </dl>
              </>
            ) : (
              <p className="mt-4 text-[13px] leading-relaxed text-muted">
                The lower median of 15 Pyth buckets decides the market.
              </p>
            )}
          </article>

          {/* middle — the live price */}
          <article
            className="plate w-[212px] p-4"
            style={{ "--tx": "210px", "--ty": "122px", "--tz": "64px", "--rot": "3deg", "--delay": "0.7s" } as CSSProperties}
          >
            <PlateHead label="SOL / USD · Pyth" live />
            <p className="num mt-3 text-[30px] leading-none tracking-tight">
              {d ? usd(d.price) : "—"}
            </p>
            <p className="num mt-2 text-[11px] text-muted">
              {d ? `± ${usd(d.conf, 3)} confidence` : "reading the feed"}
            </p>
            <div className="meter mt-3">
              <span style={{ width: d ? "100%" : "18%" }} />
            </div>
          </article>

          {/* front — the next open strike */}
          <article
            className="plate w-[246px] p-4"
            style={{ "--tx": "36px", "--ty": "252px", "--tz": "128px", "--rot": "-2deg", "--delay": "1.4s" } as CSSProperties}
          >
            <PlateHead label={open ? "Open now" : "Next series"} live={!!open} />
            {open ? (
              <>
                <p className="num mt-3 text-[13px] text-muted">
                  {open.asset} closes {open.strike.direction === 0 ? "below" : "above"}
                </p>
                <p className="num mt-0.5 text-[28px] leading-none tracking-tight">${strikeLabel(open)}</p>
                <dl className="mt-3 space-y-1.5 border-t border-line pt-2.5">
                  <PlateRow k="Implied YES" v={pct(openYes)} strong />
                  <PlateRow k="Closes in" v={openLeft != null ? duration(Math.max(openLeft, 0)) : "—"} />
                </dl>
                <Link
                  href={`/markets/${open.key}`}
                  className="mt-3 inline-flex items-center gap-1.5 text-[12px] text-fg underline-offset-4 hover:underline"
                >
                  Open market <span aria-hidden>→</span>
                </Link>
              </>
            ) : (
              <p className="mt-4 text-[13px] leading-relaxed text-muted">
                The keeper creates the next daily series at 20:30 UTC.
              </p>
            )}
          </article>
        </div>
      </div>

      {/* Mobile: one plate, in flow. */}
      <div className="lg:hidden">
        <article className="sheet p-4">
          <PlateHead label={open ? "Open now" : "Live"} live={!!open} />
          <div className="mt-3 flex items-end justify-between gap-4">
            <div>
              <p className="num text-[13px] text-muted">
                {open ? `${open.asset} closes ${open.strike.direction === 0 ? "below" : "above"}` : "SOL / USD · Pyth"}
              </p>
              <p className="num mt-1 text-[28px] leading-none tracking-tight">
                {open ? `$${strikeLabel(open)}` : d ? usd(d.price) : "—"}
              </p>
            </div>
            <div className="text-right">
              <p className="eyebrow">{open ? "Implied YES" : "Confidence"}</p>
              <p className="num mt-1 text-[15px]">{open ? pct(openYes) : d ? `± ${usd(d.conf, 3)}` : "—"}</p>
            </div>
          </div>
          {open ? (
            <Link
              href={`/markets/${open.key}`}
              className="mt-4 flex items-center justify-between border-t border-line pt-3 text-[12px]"
            >
              <span className="num text-muted">
                closes in {openLeft != null ? duration(Math.max(openLeft, 0)) : "—"}
              </span>
              <span className="inline-flex items-center gap-1.5 text-fg">
                Open <span aria-hidden>→</span>
              </span>
            </Link>
          ) : null}
        </article>
      </div>
    </div>
  );
}

function PlateHead({ label, live }: { label: string; live: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-muted">{label}</span>
      <span
        className={`size-1.5 rounded-full ${live ? "bg-fg live-dot" : "border border-line-strong"}`}
      />
    </div>
  );
}

function PlateRow({ k, v, strong = false }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-[11px] text-muted">{k}</dt>
      <dd className={`num text-[12px] ${strong ? "text-fg" : "text-fg/75"}`}>{v}</dd>
    </div>
  );
}
