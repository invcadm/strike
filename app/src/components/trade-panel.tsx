"use client";
import { useState } from "react";
import type { SwapDirection } from "@pm-amm/sdk";
import { QuoteAge, RuleBox, TxNote } from "./bits";
import { useWallet } from "./providers";
import { Button, Field, Row, Segmented } from "./ui";
import { USDC_UNIT } from "@/lib/config";
import { parseNum, pct, units } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { type MarketView, ruleText } from "@/lib/markets";
import { DEFAULT_SLIPPAGE, type Side, quoteBuy, quoteSell } from "@/lib/quote";
import { useLivePool, useTx } from "@/lib/trade";

const SLIPPAGES = [0.005, 0.01, 0.02];

export function TradePanel({ m }: { m: MarketView }) {
  const now = useNow();
  const wallet = useWallet();
  const live = useLivePool(m.key);
  const tx = useTx();
  const [mode, setMode] = useState<"buy" | "sell">("buy");
  const [side, setSide] = useState<Side>("yes");
  const [amount, setAmount] = useState("10");
  const [slip, setSlip] = useState(DEFAULT_SLIPPAGE);

  const pool = now ? live.pool(now) : null;
  const n = parseNum(amount);
  const raw = Number.isFinite(n) && n > 0 ? Math.floor(n * USDC_UNIT) : 0;

  const mint = live.pm ? (side === "yes" ? live.pm.yesMint : live.pm.noMint) : null;
  const held = mint ? Number(wallet.tokens.data?.get(mint.toBase58()) ?? 0n) : 0;
  const usdcRaw = Math.floor((wallet.balances?.usdc ?? 0) * USDC_UNIT);

  const buy = mode === "buy" && pool && raw > 0 ? quoteBuy(pool, raw, side, slip) : null;
  const sell = mode === "sell" && pool && raw > 0 ? quoteSell(pool, raw, side, slip) : null;
  const balanceOk = mode === "buy" ? raw <= usdcRaw : raw <= held;
  const sideLabel = side.toUpperCase();
  const quoteOk = mode === "buy" ? !!buy && buy.output > 0 : !!sell && sell.output > 0;
  const disabled = !tx.ready || live.stale || !quoteOk || !balanceOk || tx.busy;

  const send = async () => {
    if (tx.busy) return;
    const dir = (mode === "buy" ? `usdcTo${side === "yes" ? "Yes" : "No"}` : `${side}ToUsdc`) as SwapDirection;
    const q = mode === "buy" ? buy! : sell!;
    const ok = await tx.swap(m.pmMarket, dir, q.amountIn, q.minOut, `${mode === "buy" ? "Buy" : "Sell"} ${sideLabel}`);
    if (!ok) void live.refresh();
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <Segmented
          label="Action"
          disabled={tx.busy}
          value={mode}
          onChange={(v) => {
            setMode(v);
            tx.setState({ kind: "idle" });
          }}
          options={[
            { value: "buy", label: "Buy" },
            { value: "sell", label: "Sell" },
          ]}
        />
        <Segmented
          label="Outcome"
          disabled={tx.busy}
          value={side}
          onChange={(v) => {
            setSide(v);
            tx.setState({ kind: "idle" });
          }}
          options={[
            { value: "yes", label: "YES" },
            { value: "no", label: "NO" },
          ]}
        />
      </div>

      <Field
        label={mode === "buy" ? "You pay" : `${sideLabel} tokens to sell`}
        disabled={tx.busy}
        suffix={mode === "buy" ? "USDC" : sideLabel}
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        placeholder="0.00"
        hint={
          <span className="flex justify-between">
            <span>
              {mode === "buy"
                ? `Balance ${wallet.balances ? wallet.balances.usdc.toFixed(2) : "—"} USDC`
                : `You hold ${units(held)} ${sideLabel}`}
            </span>
            {mode === "sell" && held > 0 ? (
              <button
                type="button"
                disabled={tx.busy}
                className="underline underline-offset-4 hover:text-amber disabled:opacity-40"
                onClick={() => setAmount(String(held / USDC_UNIT))}
              >
                Max
              </button>
            ) : null}
          </span>
        }
      />

      <dl className="border-y border-line py-1">
        <div className="flex items-center justify-between border-b border-line py-2">
          <span className="eyebrow">Quote</span>
          <QuoteAge ageMs={live.ageMs} stale={live.stale} />
        </div>
        {mode === "buy" ? (
          <>
            <Row label="Premium (you pay)" value={buy ? `${units(buy.amountIn)} USDC` : "—"} />
            <Row label="Fee (2%, included)" value={buy ? `${units(buy.fee)} USDC` : "—"} />
            <Row label="Average price" value={buy ? `${buy.avgPrice.toFixed(4)} USDC / token` : "—"} />
            <Row label={`Implied ${sideLabel} now → after`} value={buy ? `${pct(buy.priceBefore)} → ${pct(buy.priceAfter)}` : "—"} />
            <Row label={`Max payout if ${sideLabel}`} value={buy ? `${units(buy.output)} USDC` : "—"} strong />
            <Row label={`Min received (${(slip * 100).toFixed(1)}% slippage)`} value={buy ? `${units(buy.minOut)} ${sideLabel}` : "—"} />
            <Row label="Max loss" value={buy ? `${units(buy.amountIn)} USDC (the premium)` : "—"} />
          </>
        ) : (
          <>
            <Row label="You sell" value={sell ? `${units(sell.amountIn)} ${sideLabel}` : "—"} />
            <Row label="Fee (2%, off the output)" value={sell ? `${units(sell.fee)} USDC` : "—"} />
            <Row label="Average price" value={sell ? `${sell.avgPrice.toFixed(4)} USDC / token` : "—"} />
            <Row label="You receive" value={sell ? `${units(sell.output)} USDC` : "—"} strong />
            <Row label={`Min received (${(slip * 100).toFixed(1)}% slippage)`} value={sell ? `${units(sell.minOut)} USDC` : "—"} />
          </>
        )}
      </dl>

      <div className="flex items-center justify-between gap-3">
        <span className="eyebrow">Slippage</span>
        <div className="flex gap-1">
          {SLIPPAGES.map((s) => (
            <button
              key={s}
              type="button"
              disabled={tx.busy}
              onClick={() => setSlip(s)}
              className={`num border px-2 py-1 text-[11px] transition-colors disabled:opacity-40 ${slip === s ? "border-fg bg-fg text-contrast" : "border-line text-muted hover:border-fg/50 hover:text-fg"}`}
            >
              {(s * 100).toFixed(1)}%
            </button>
          ))}
        </div>
      </div>

      <RuleBox rule={ruleText(m)} />

      <Button className="w-full py-3" disabled={disabled} onClick={send}>
        {tx.state.kind === "pending"
          ? "Sending…"
          : tx.state.kind === "uncertain"
            ? "Check transaction status"
            : !balanceOk
            ? mode === "buy"
              ? "Not enough USDC"
              : `Not enough ${sideLabel}`
            : live.stale
              ? "Refreshing quote…"
              : mode === "buy"
                ? `Buy ${sideLabel} for ${raw ? units(raw) : "0.00"} USDC`
                : `Sell ${raw ? units(raw) : "0.00"} ${sideLabel}`}
      </Button>
      <TxNote state={tx.state} onRequote={() => void live.refresh()} onRecover={() => void tx.recover()} />
      {live.error ? <p className="text-xs text-bad">Quote error: {live.error}</p> : null}
    </div>
  );
}
