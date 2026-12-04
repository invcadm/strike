"use client";
import Link from "next/link";
import { PublicKey } from "@solana/web3.js";
import {
  ASSETS,
  STATUS_FALLBACK_SETTLED,
  STATUS_SETTLED,
  bucketRange,
  filledCount,
  fromFixedRaw,
  isFilled,
  lowerMedian,
  pythFeedAccount,
  verdict,
} from "@strike/sdk";
import { PhaseBadge, RuleBox } from "@/components/bits";
import { useWallet } from "@/components/providers";
import { Badge, Empty, ErrorNote, Eyebrow, ExtLink, Skeleton, Stat } from "@/components/ui";
import { solscanAccount, PUSH_ORACLE } from "@/lib/config";
import { duration, hhmmss, usd } from "@/lib/format";
import { useNow, usePoll } from "@/lib/hooks";
import { buildViews, phaseOf, ruleText, strikeLabel, utcStamp } from "@/lib/markets";
import { fetchPmMarket } from "@/lib/pm";
import { fetchStrikeMarketFor } from "@/lib/strike";

function parseKey(id: string): PublicKey | null {
  try {
    return new PublicKey(id);
  } catch {
    return null;
  }
}

const side = (s: number) => (s === 1 ? "YES" : s === 2 ? "NO" : "—");

export function ProofView({ id }: { id: string }) {
  const { connection } = useWallet();
  const key = parseKey(id);
  const now = useNow();
  const q = usePoll(key ? `proof:${id}` : null, async () => {
    const sm = await fetchStrikeMarketFor(connection, key!);
    if (!sm) return null;
    const pm = await fetchPmMarket(connection, key!).catch(() => null);
    return buildViews([sm], new Map(pm ? [[id, pm]] : []))[0];
  });

  if (!key) return <Empty title="Invalid address">{id} is not a Solana address.</Empty>;
  if (q.loading && q.data === undefined) return <Skeleton className="h-96" />;
  if (q.error && q.data === undefined) return <ErrorNote>Could not load: {q.error}</ErrorNote>;
  const m = q.data;
  if (!m)
    return (
      <Empty title="No Strike market here">
        No StrikeMarket account settles pm-AMM market <span className="num break-all">{id}</span>.
      </Empty>
    );

  const s = m.strike;
  const expo = s.strikeExpo;
  const decimals = m.asset ? Math.max(ASSETS[m.asset].decimals, 2) : 2;
  const fmt = (raw: bigint) => usd(fromFixedRaw(raw, expo), decimals);
  const phase = now ? phaseOf(m, now) : "open";
  const filled = filledCount(s.filledMask, s.bucketCount);
  const median = lowerMedian(s.prices, s.filledMask, s.bucketCount);
  const computed = median != null ? verdict(s.direction, median, s.strikePrice) : null;
  const settled = s.status === STATUS_SETTLED || s.status === STATUS_FALLBACK_SETTLED;
  const consistent =
    s.status === STATUS_SETTLED ? computed === s.winningSide && median === s.settlePrice : null;
  const settleAt = m.windowEndTs + s.settleGraceSecs;
  const fallbackAt = m.windowEndTs + s.fallbackDelaySecs;
  const medianIdx = median != null ? s.prices.findIndex((p, i) => i < s.bucketCount && isFilled(s.filledMask, i) && p === median) : -1;
  const cmp = s.direction === 0 ? "<" : ">";

  const bucketState = (b: number, end: number) => {
    const on = isFilled(s.filledMask, b);
    if (on) return "filled" as const;
    if (settled || now >= end) return "empty" as const;
    return now >= bucketRange(s.obsStartTs, s.bucketSecs, b)[0] ? ("collecting" as const) : ("upcoming" as const);
  };

  return (
    <div className="space-y-12">
      <header className="space-y-5">
        <div className="flex flex-wrap items-center gap-3">
          <Eyebrow>Proof of settlement</Eyebrow>
          <PhaseBadge phase={phase} />
        </div>
        <h1 className="display text-[clamp(2rem,6vw,3.4rem)]">
          {m.asset} {s.direction === 0 ? "below" : "above"} <span className="num">${strikeLabel(m)}</span>
        </h1>
        <p className="num text-[11px] text-muted">{m.name}</p>
      </header>

      {s.status === STATUS_FALLBACK_SETTLED ? (
        <div className="border-l-2 border-bad bg-bad/5 px-4 py-3 text-[13px] leading-relaxed">
          <p className="eyebrow text-bad">Fallback settled</p>
          <p className="mt-2 text-fg">
            Only {filled} of {s.bucketCount} buckets were filled (minimum {s.minFilled}), so the oracle median could not
            settle this market. After the {duration(s.fallbackDelaySecs)} fallback delay the admin set the outcome to{" "}
            <span className="num">{side(s.winningSide)}</span> at {utcStamp(s.settledAt)}. This result did not come from
            the Pyth median.
          </p>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-x-6 gap-y-8 border-y border-line py-6 md:grid-cols-5">
        <Stat label="Window" value={`${hhmmss(s.obsStartTs).slice(0, 5)}–${hhmmss(m.windowEndTs).slice(0, 5)}`} sub={`UTC · ${utcStamp(s.obsStartTs).slice(0, 10)}`} />
        <Stat
          label="Filled buckets"
          value={
            <>
              {filled}
              <span className="text-muted">/{s.bucketCount}</span>
            </>
          }
          sub={`min ${s.minFilled} to settle`}
          accent={filled >= s.minFilled}
        />
        <Stat label={settled ? "Lower median" : "Median so far"} value={median != null ? fmt(median) : "—"} sub={settled ? "of filled buckets" : "provisional"} />
        <Stat label="Strike" value={fmt(s.strikePrice)} sub={`YES if median ${cmp} strike`} />
        <Stat
          label={settled ? "On-chain result" : "Verdict so far"}
          value={settled ? side(s.winningSide) : computed ? side(computed) : "—"}
          sub={settled ? `settled ${utcStamp(s.settledAt)}` : "not final"}
          accent
        />
      </div>

      <section className="grid gap-10 md:grid-cols-2">
        <div>
          <Eyebrow>Checks</Eyebrow>
          <ul className="mt-4 space-y-2.5 text-[13px] leading-relaxed text-muted">
            <li>
              pm-AMM market:{" "}
              <span className="text-fg">
                {m.pm ? (m.pm.resolved ? `resolved ${side(m.pm.winningSide)}` : "not resolved yet") : "account not found"}
              </span>
            </li>
            {consistent != null ? (
              <li>
                Recomputed median and verdict from the buckets below:{" "}
                <span className={consistent ? "text-good" : "text-bad"}>{consistent ? "match on-chain" : "MISMATCH"}</span>
              </li>
            ) : null}
            {!settled ? (
              <li>
                Settlement opens {utcStamp(settleAt)}
                {now && settleAt > now ? ` (in ${duration(settleAt - now)})` : ""}; anyone can call it.
              </li>
            ) : null}
            {!settled && filled < s.minFilled && now >= m.windowEndTs ? (
              <li className="text-fg">
                Below the minimum: if it stays that way, an admin fallback becomes possible at {utcStamp(fallbackAt)}.
              </li>
            ) : null}
            <li>Max Pyth confidence: {(s.maxConfBps / 100).toFixed(2)}% of price</li>
          </ul>
        </div>
        <div>
          <Eyebrow>Accounts</Eyebrow>
          <ul className="mt-4 space-y-2.5 text-[13px] text-muted">
            <li>
              <ExtLink href={solscanAccount(m.strikeAddress)}>StrikeMarket</ExtLink>
            </li>
            <li>
              <ExtLink href={solscanAccount(m.pmMarket)}>pm-AMM market</ExtLink>
            </li>
            <li>
              <ExtLink href={solscanAccount(pythFeedAccount(s.feedId, 0, PUSH_ORACLE))}>Pyth {m.asset} feed</ExtLink>{" "}
              <span className="num text-[10px] text-dim">0x{s.feedId.slice(0, 10)}…</span>
            </li>
            <li>
              <Link href={`/markets/${m.key}`} className="underline decoration-line-strong underline-offset-4 hover:text-fg">
                Market page
              </Link>
            </li>
          </ul>
        </div>
      </section>

      <RuleBox rule={ruleText(m)} />

      <section>
        <Eyebrow>Buckets · earliest Pyth update in each</Eyebrow>

        <div className="mt-4 hidden overflow-x-auto md:block">
          <table className="table min-w-[560px]">
            <thead>
              <tr>
                {["#", "Bucket (UTC)", "Price", "Published", "State"].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: s.bucketCount }, (_, b) => {
                const [start, end] = bucketRange(s.obsStartTs, s.bucketSecs, b);
                const on = isFilled(s.filledMask, b);
                const state = bucketState(b, end);
                const isMedian = b === medianIdx;
                return (
                  <tr key={b} className={isMedian ? "bg-raise" : ""}>
                    <td className="num text-muted">{String(b).padStart(2, "0")}</td>
                    <td className="num">
                      {hhmmss(start)}–{hhmmss(end)}
                    </td>
                    <td className={`num ${on ? "" : "text-dim"}`}>
                      {on ? fmt(s.prices[b]) : "—"}
                      {isMedian ? <span className="eyebrow ml-2">median</span> : null}
                    </td>
                    <td className="num text-muted">
                      {on ? (
                        <>
                          {hhmmss(s.publishTimes[b])} <span className="text-dim">+{s.publishTimes[b] - start}s</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <Badge tone={state === "filled" ? "good" : state === "collecting" ? "amber" : state === "empty" ? "bad" : "muted"}>
                        {state}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <ul className="mt-4 border-b border-line md:hidden">
          {Array.from({ length: s.bucketCount }, (_, b) => {
            const [start, end] = bucketRange(s.obsStartTs, s.bucketSecs, b);
            const on = isFilled(s.filledMask, b);
            const state = bucketState(b, end);
            const isMedian = b === medianIdx;
            return (
              <li key={b} className="flex items-center justify-between gap-3 border-t border-line py-3">
                <div className="min-w-0">
                  <p className="num text-[12px]">
                    {hhmmss(start)}–{hhmmss(end)}
                  </p>
                  <p className="num mt-0.5 text-[10px] text-dim">
                    {on ? `+${s.publishTimes[b] - start}s` : `bucket ${String(b).padStart(2, "0")}`}
                  </p>
                </div>
                <p className={`num text-[13px] ${on ? "" : "text-dim"}`}>{on ? fmt(s.prices[b]) : "—"}</p>
                <div className="flex shrink-0 items-center gap-2">
                  {isMedian ? <span className="eyebrow">med</span> : null}
                  <Badge tone={state === "filled" ? "good" : state === "collecting" ? "amber" : state === "empty" ? "bad" : "muted"}>
                    {state}
                  </Badge>
                </div>
              </li>
            );
          })}
        </ul>

        <p className="mt-4 text-[11px] leading-relaxed text-muted">
          A bucket keeps the update with the earliest publish time inside it. The lower median of filled buckets is
          compared to the strike; ties settle NO.
        </p>
      </section>
    </div>
  );
}
