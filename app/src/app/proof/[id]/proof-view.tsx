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

  return (
    <div className="space-y-10">
      <header className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <Eyebrow>Proof of settlement</Eyebrow>
          <PhaseBadge phase={phase} />
        </div>
        <h1 className="font-display text-4xl leading-tight sm:text-5xl">
          {m.asset} {s.direction === 0 ? "below" : "above"} <span className="num text-amber">${strikeLabel(m)}</span>
        </h1>
        <p className="num text-sm text-muted">{m.name}</p>
      </header>

      {s.status === STATUS_FALLBACK_SETTLED ? (
        <div className="rounded-md border border-bad/50 bg-bad/5 p-4 text-sm leading-relaxed">
          <p className="eyebrow text-bad">Fallback settled</p>
          <p className="mt-2 text-fg">
            Only {filled} of {s.bucketCount} buckets were filled (minimum {s.minFilled}), so the oracle median could not
            settle this market. After the {duration(s.fallbackDelaySecs)} fallback delay the admin set the outcome to{" "}
            <span className="num text-amber">{side(s.winningSide)}</span> at {utcStamp(s.settledAt)}. This result did
            not come from the Pyth median.
          </p>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-6 border-y border-line py-5 md:grid-cols-5">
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

      <section className="grid gap-6 md:grid-cols-2">
        <div className="space-y-2 text-sm">
          <Eyebrow>Checks</Eyebrow>
          <ul className="space-y-1.5 text-muted">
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
              <li className="text-amber">
                Below the minimum: if it stays that way, an admin fallback becomes possible at {utcStamp(fallbackAt)}.
              </li>
            ) : null}
            <li>Max Pyth confidence: {(s.maxConfBps / 100).toFixed(2)}% of price</li>
          </ul>
        </div>
        <div className="space-y-2 text-sm">
          <Eyebrow>Accounts</Eyebrow>
          <ul className="space-y-1.5 text-muted">
            <li>
              <ExtLink href={solscanAccount(m.strikeAddress)}>StrikeMarket</ExtLink>
            </li>
            <li>
              <ExtLink href={solscanAccount(m.pmMarket)}>pm-AMM market</ExtLink>
            </li>
            <li>
              <ExtLink href={solscanAccount(pythFeedAccount(s.feedId, 0, PUSH_ORACLE))}>Pyth {m.asset} feed</ExtLink>{" "}
              <span className="num text-[11px] text-dim">0x{s.feedId.slice(0, 10)}…</span>
            </li>
            <li>
              <Link href={`/markets/${m.key}`} className="underline decoration-line-strong underline-offset-4 hover:text-amber">
                Market page
              </Link>
            </li>
          </ul>
        </div>
      </section>

      <RuleBox rule={ruleText(m)} />

      <section className="space-y-3">
        <Eyebrow>Buckets · earliest Pyth update in each</Eyebrow>
        <div className="overflow-x-auto rounded-md border border-line">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="border-b border-line text-left">
                {["#", "Bucket (UTC)", "Price", "Published", "State"].map((h) => (
                  <th key={h} className="eyebrow px-3 py-2 font-normal">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {Array.from({ length: s.bucketCount }, (_, b) => {
                const [start, end] = bucketRange(s.obsStartTs, s.bucketSecs, b);
                const on = isFilled(s.filledMask, b);
                const state = on
                  ? "filled"
                  : settled || now >= end
                    ? "empty"
                    : now >= start
                      ? "collecting"
                      : "upcoming";
                const isMedian = b === medianIdx;
                return (
                  <tr key={b} className={isMedian ? "bg-amber/5" : ""}>
                    <td className="num px-3 py-2 text-muted">{String(b).padStart(2, "0")}</td>
                    <td className="num px-3 py-2">
                      {hhmmss(start)}–{hhmmss(end)}
                    </td>
                    <td className={`num px-3 py-2 ${on ? (isMedian ? "text-amber" : "") : "text-dim"}`}>
                      {on ? fmt(s.prices[b]) : "—"}
                      {isMedian ? <span className="eyebrow ml-2 text-amber">median</span> : null}
                    </td>
                    <td className="num px-3 py-2 text-muted">
                      {on ? (
                        <>
                          {hhmmss(s.publishTimes[b])} <span className="text-dim">+{s.publishTimes[b] - start}s</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-2">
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
        <p className="text-xs text-muted">
          A bucket keeps the update with the earliest publish time inside it. The lower median of filled buckets is
          compared to the strike; ties settle NO.
        </p>
      </section>
    </div>
  );
}
