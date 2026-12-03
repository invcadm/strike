"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { QuoteAge, RuleBox, TxNote } from "@/components/bits";
import { NO_MARKETS } from "@/components/market-card";
import { useMarkets, useSolPrice, useWallet } from "@/components/providers";
import { Button, Empty, Eyebrow, Field, PageHead, Panel, Row, Segmented, Skeleton } from "@/components/ui";
import { USDC_UNIT, IS_MAINNET } from "@/lib/config";
import { parseNum, pct, units, usd, duration } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { impliedYes, isTradable, ruleText, strikeLabel, suggestStrike, utcStamp } from "@/lib/markets";
import { DEFAULT_SLIPPAGE, sizeForPayout, yesPrice } from "@/lib/quote";
import { useLivePool, useTx } from "@/lib/trade";

export default function HedgePage() {
  const markets = useMarkets();
  const price = useSolPrice();
  const wallet = useWallet();
  const now = useNow();

  const [size, setSize] = useState("");
  const [collateral, setCollateral] = useState("");
  const [liq, setLiq] = useState("");
  const [payout, setPayout] = useState("");
  const [payoutTouched, setPayoutTouched] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  const candidates = useMemo(
    () =>
      (markets.data ?? [])
        .filter((m) => m.asset === "SOL" && m.strike.direction === 0 && now > 0 && isTradable(m, now))
        .sort((a, b) => a.strikeUsd - b.strikeUsd),
    [markets.data, now],
  );

  const liqN = parseNum(liq);
  const sizeN = parseNum(size);
  const collN = parseNum(collateral);
  const spot = price.data?.price ?? null;
  const suggested = suggestStrike(candidates, liqN);
  const selected = candidates.find((m) => m.key === picked) ?? suggested;

  const payoutN = payoutTouched ? parseNum(payout) : collN;
  const payoutRaw = Number.isFinite(payoutN) && payoutN > 0 ? Math.floor(payoutN * USDC_UNIT) : 0;

  const live = useLivePool(selected?.key ?? null);
  const tx = useTx();
  const pool = now ? live.pool(now) : null;
  const quote = pool && payoutRaw > 0 ? sizeForPayout(pool, payoutRaw, "yes", DEFAULT_SLIPPAGE, payoutRaw) : null;
  const usdcRaw = Math.floor((wallet.balances?.usdc ?? 0) * USDC_UNIT);
  const canPay = quote ? quote.amountIn <= usdcRaw : false;
  const busy = tx.busy;

  const notional = Number.isFinite(sizeN) && spot ? sizeN * spot : null;
  const liqDist = spot && Number.isFinite(liqN) && liqN > 0 ? (spot - liqN) / spot : null;
  const leverage = notional && Number.isFinite(collN) && collN > 0 ? notional / collN : null;

  const buy = async () => {
    if (!selected || !quote || busy) return;
    const ok = await tx.swap(selected.pmMarket, "usdcToYes", quote.amountIn, quote.minOut, "Hedge");
    if (!ok) void live.refresh();
  };

  return (
    <div>
      <PageHead eyebrow="Hedge" title={<>Cover your liquidation level.</>}>
        Enter your position. Strike finds the closest daily market at or above your liquidation price and quotes a
        fixed payout. It pays if the <span className="text-fg">20:00 UTC settlement median</span> of SOL is below the
        strike. It does not track mid-day wicks.
      </PageHead>

      <div className="grid gap-8 lg:grid-cols-[1fr_420px]">
        <div className="space-y-8">
          <Panel className="space-y-5 p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Segmented
                label="Asset"
                disabled={busy}
                value="SOL"
                onChange={() => {}}
                options={[
                  { value: "SOL", label: "SOL" },
                  { value: "ETH", label: "ETH", disabled: true, note: "soon" },
                  { value: "BTC", label: "BTC", disabled: true, note: "soon" },
                ]}
              />
              <Segmented
                label="Position"
                disabled={busy}
                value="long"
                onChange={() => {}}
                options={[
                  { value: "long", label: "Long" },
                  { value: "short", label: "Short", disabled: true, note: "soon" },
                ]}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Position size" suffix="SOL" value={size} onChange={(e) => setSize(e.target.value)} placeholder="25" disabled={busy} />
              <Field label="Collateral" suffix="USD" value={collateral} onChange={(e) => setCollateral(e.target.value)} placeholder="500" disabled={busy} />
              <Field label="Liquidation price" suffix="USD" value={liq} onChange={(e) => setLiq(e.target.value)} placeholder="68.00" disabled={busy} />
            </div>
            <dl className="grid grid-cols-3 gap-4 border-t border-line pt-4 text-sm">
              <div>
                <dt className="eyebrow">SOL now</dt>
                <dd className="num mt-1">{usd(spot)}</dd>
              </div>
              <div>
                <dt className="eyebrow">Liq. distance</dt>
                <dd className={`num mt-1 ${liqDist != null && liqDist < 0 ? "text-bad" : ""}`}>{liqDist != null ? pct(liqDist) : "—"}</dd>
              </div>
              <div>
                <dt className="eyebrow">Leverage</dt>
                <dd className="num mt-1">{leverage ? `${leverage.toFixed(1)}×` : "—"}</dd>
              </div>
            </dl>
          </Panel>

          <section className="space-y-3">
            <div className="flex items-end justify-between">
              <Eyebrow>Open SOL strikes · pays if close is below</Eyebrow>
              {selected ? <span className="num text-xs text-muted">closes {utcStamp(selected.tradingEndTs)}</span> : null}
            </div>
            {markets.loading && !markets.data ? (
              <Skeleton className="h-20" />
            ) : candidates.length ? (
              <div className="flex flex-wrap gap-2">
                {candidates.map((m) => {
                  const active = selected?.key === m.key;
                  const yes = impliedYes(m, now);
                  return (
                    <button
                      key={m.key}
                      type="button"
                      disabled={busy}
                      onClick={() => setPicked(m.key)}
                      className={`rounded border px-3 py-2 text-left transition-colors disabled:opacity-40 ${
                        active ? "border-amber bg-raise" : "border-line-strong hover:border-fg/50"
                      }`}
                    >
                      <span className={`num block text-base ${active ? "text-amber" : ""}`}>${strikeLabel(m)}</span>
                      <span className="num block text-[11px] text-muted">
                        {pct(yes)}
                        {suggested?.key === m.key ? " · suggested" : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : markets.data ? (
              <Empty title="No open SOL strikes">{NO_MARKETS}.</Empty>
            ) : null}
            {candidates.length && Number.isFinite(liqN) && liqN > 0 && !suggested ? (
              <p className="text-sm text-amber">
                No open strike at or above {usd(liqN)}. A lower strike only pays if SOL settles below it, which is
                past your liquidation price.
              </p>
            ) : null}
          </section>

          <div className="space-y-3 text-sm leading-relaxed text-muted">
            <Eyebrow>What you are buying</Eyebrow>
            <p>
              YES tokens of a daily pm-AMM market. Each pays 1 USDC if the settlement rule resolves YES, nothing
              otherwise. The rule uses the median of Pyth prices recorded over 30 minutes after 20:00 UTC.
            </p>
            <p>
              <span className="text-fg">Basis risk:</span> your exchange liquidates on its own price at any moment. If
              SOL wicks below your level at 14:00 and recovers by 20:00, you can be liquidated while this pays nothing.
              If SOL settles below the strike without touching your level, it pays anyway. This is a price market
              {IS_MAINNET ? ", not insurance." : " on devnet, not insurance."}
            </p>
          </div>
        </div>

        <Panel className="h-fit space-y-5 p-5 lg:sticky lg:top-20">
          <div className="flex items-center justify-between">
            <Eyebrow>Your hedge</Eyebrow>
            {selected ? <QuoteAge ageMs={live.ageMs} stale={live.stale} /> : null}
          </div>

          {selected ? (
            <>
              <div>
                <p className="font-display text-2xl leading-tight">
                  Pays <span className="num text-amber">{payoutRaw ? units(payoutRaw) : "—"}</span> USDC if SOL settles
                  below <span className="num">${strikeLabel(selected)}</span>
                </p>
                <p className="num mt-1 text-xs text-muted">
                  trading closes in {now ? duration(selected.tradingEndTs - now) : "—"} · {utcStamp(selected.tradingEndTs)}
                </p>
              </div>

              <Field
                label="Payout"
                suffix="USDC"
                disabled={busy}
                value={payoutTouched ? payout : Number.isFinite(collN) ? String(collN) : ""}
                onChange={(e) => {
                  setPayoutTouched(true);
                  setPayout(e.target.value);
                }}
                placeholder="500"
                hint="Defaults to your collateral."
              />

              <dl className="rounded border border-line bg-ink px-3 py-1">
                <Row label="Premium (you pay)" value={quote ? `${units(quote.amountIn)} USDC` : "—"} strong />
                <Row label="Fee (2%, included)" value={quote ? `${units(quote.fee)} USDC` : "—"} />
                <Row label="Average price" value={quote ? `${quote.avgPrice.toFixed(4)} / token` : "—"} />
                <Row label="Implied probability" value={pool ? pct(yesPrice(pool)) : "—"} />
                <Row label="Max payout" value={quote ? `${units(quote.output)} USDC` : "—"} strong />
                <Row label={`Min payout (${(DEFAULT_SLIPPAGE * 100).toFixed(1)}% slippage)`} value={quote ? `${units(quote.minOut)} USDC` : "—"} />
                <Row label="Max loss" value={quote ? `${units(quote.amountIn)} USDC = premium` : "—"} />
              </dl>
              {pool && payoutRaw > 0 && !quote ? (
                <p className="text-sm text-amber">The pool cannot fill this payout for less than the payout itself. Try a smaller amount.</p>
              ) : null}

              <RuleBox rule={ruleText(selected)} proofHref={`/proof/${selected.key}`} />

              <Button className="w-full py-3" disabled={!quote || !tx.ready || live.stale || !canPay || busy} onClick={buy}>
                {tx.state.kind === "pending"
                  ? "Sending…"
                  : tx.state.kind === "uncertain"
                    ? "Check transaction status"
                    : !payoutRaw
                    ? "Enter collateral or payout"
                    : quote && !canPay
                      ? "Not enough USDC"
                      : live.stale
                        ? "Refreshing quote…"
                        : `Buy hedge for ${quote ? units(quote.amountIn) : "—"} USDC`}
              </Button>
              <TxNote state={tx.state} onRequote={() => void live.refresh()} onRecover={() => void tx.recover()} />
              {tx.state.kind === "done" ? (
                <Link href="/portfolio" className="block text-sm text-amber underline underline-offset-4">
                  View in portfolio
                </Link>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted">
              {candidates.length ? "Enter your liquidation price, or pick a strike." : NO_MARKETS + "."}
            </p>
          )}
        </Panel>
      </div>
    </div>
  );
}
