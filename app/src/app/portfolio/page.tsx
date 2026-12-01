"use client";
import Link from "next/link";
import { PhaseBadge, QuoteAge, TxNote } from "@/components/bits";
import { useMarkets, useWallet } from "@/components/providers";
import { Button, Empty, ErrorNote, Eyebrow, ExtLink, PageHead, Skeleton, Stat } from "@/components/ui";
import { solscanAccount } from "@/lib/config";
import { shortAddr, units } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { type MarketView, isTradable, phaseOf, strikeLabel } from "@/lib/markets";
import { type Side, quoteSell } from "@/lib/quote";
import { useLivePool, useTx } from "@/lib/trade";
import { noMintPda, yesMintPda } from "@strike/sdk";

interface Position {
  m: MarketView;
  side: Side;
  amount: number;
}

function PositionRow({ p }: { p: Position }) {
  const now = useNow();
  const tradable = now > 0 && isTradable(p.m, now);
  const live = useLivePool(tradable ? p.m.key : null);
  const tx = useTx();
  const phase = now ? phaseOf(p.m, now) : "open";
  const pool = tradable && now ? live.pool(now) : null;
  const sell = pool ? quoteSell(pool, p.amount, p.side) : null;
  const resolved = !!p.m.pm?.resolved;
  const winSide = resolved ? p.m.pm!.winningSide : 0;
  const won = resolved && winSide === (p.side === "yes" ? 1 : 2);
  const value = resolved ? (won ? p.amount : 0) : (sell?.output ?? null);
  const S = p.side.toUpperCase();

  return (
    <li className="grid gap-4 py-5 sm:grid-cols-[1.4fr_1fr_1fr_auto] sm:items-center">
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`num text-sm ${p.side === "yes" ? "text-amber" : "text-no"}`}>{S}</span>
          <Link href={`/markets/${p.m.key}`} className="num text-sm hover:text-amber">
            {p.m.asset} {p.m.strike.direction === 0 ? "<" : ">"} ${strikeLabel(p.m)}
          </Link>
          <PhaseBadge phase={phase} />
        </div>
        <p className="num truncate text-[11px] text-dim">{p.m.name}</p>
      </div>
      <Stat label="Tokens" value={units(p.amount)} sub={`pays ${units(p.amount)} mUSDC if ${S}`} />
      <Stat
        label={resolved ? "Claimable" : "Value now"}
        value={value != null ? `${units(value)}` : "—"}
        sub={resolved ? (won ? "winning side" : "losing side") : tradable ? <QuoteAge ageMs={live.ageMs} stale={live.stale} /> : "trading closed"}
      />
      <div className="flex flex-col items-stretch gap-2 sm:items-end">
        {resolved ? (
          won ? (
            <Button disabled={!tx.ready || tx.state.kind === "pending"} onClick={() => tx.claim(p.m.pmMarket)}>
              Claim {units(p.amount)} mUSDC
            </Button>
          ) : (
            <span className="text-xs text-muted">Nothing to claim</span>
          )
        ) : tradable ? (
          <Button
            variant="ghost"
            disabled={!tx.ready || !sell || sell.output <= 0 || live.stale || tx.state.kind === "pending"}
            onClick={async () => {
              if (!sell) return;
              const ok = await tx.swap(p.m.pmMarket, p.side === "yes" ? "yesToUsdc" : "noToUsdc", sell.amountIn, sell.minOut, `Sell ${S}`);
              if (!ok) void live.refresh();
            }}
          >
            Sell for {sell ? units(sell.output) : "—"}
          </Button>
        ) : (
          <Link href={`/proof/${p.m.key}`} className="text-xs text-muted underline underline-offset-4 hover:text-amber">
            Awaiting settlement · proof
          </Link>
        )}
        <div className="sm:max-w-64 sm:text-right">
          <TxNote state={tx.state} onRequote={() => void live.refresh()} />
        </div>
      </div>
    </li>
  );
}

export default function PortfolioPage() {
  const wallet = useWallet();
  const markets = useMarkets();
  const tokens = wallet.tokens.data;
  const addr = wallet.publicKey?.toBase58();

  const positions: Position[] = [];
  for (const m of markets.data ?? []) {
    const yesMint = (m.pm?.yesMint ?? yesMintPda(m.pmMarket)).toBase58();
    const noMint = (m.pm?.noMint ?? noMintPda(m.pmMarket)).toBase58();
    const y = Number(tokens?.get(yesMint) ?? 0n);
    const n = Number(tokens?.get(noMint) ?? 0n);
    if (y > 0) positions.push({ m, side: "yes", amount: y });
    if (n > 0) positions.push({ m, side: "no", amount: n });
  }
  positions.sort((a, b) => b.m.tradingEndTs - a.m.tradingEndTs);
  const loading = (markets.loading && !markets.data) || (wallet.tokens.loading && !tokens);

  return (
    <div className="space-y-12">
      <PageHead eyebrow="Portfolio" title="Your positions">
        Tokens held by this browser&apos;s burner wallet. Winning tokens redeem for 1 mUSDC each after settlement.
      </PageHead>

      <div className="grid grid-cols-2 gap-6 border-y border-line py-5 sm:grid-cols-4">
        <Stat label="Wallet" value={addr ? shortAddr(addr) : "—"} sub={addr ? <ExtLink href={solscanAccount(addr)}>Solscan</ExtLink> : wallet.status} />
        <Stat label="mUSDC" value={wallet.balances ? wallet.balances.usdc.toFixed(2) : "—"} accent />
        <Stat label="SOL (fees)" value={wallet.balances ? wallet.balances.sol.toFixed(4) : "—"} />
        <Stat label="Positions" value={positions.length} />
      </div>

      {wallet.error ? <ErrorNote>Wallet: {wallet.error}</ErrorNote> : null}
      {markets.error && !markets.data ? <ErrorNote>Could not load markets: {markets.error}</ErrorNote> : null}

      <section className="space-y-2">
        <Eyebrow>Strike positions</Eyebrow>
        {loading ? (
          <Skeleton className="h-28" />
        ) : positions.length ? (
          <ul className="divide-y divide-line border-y border-line">
            {positions.map((p) => (
              <PositionRow key={`${p.m.key}:${p.side}`} p={p} />
            ))}
          </ul>
        ) : (
          <Empty title="No positions yet">
            Buy a hedge or trade a market and it shows up here.{" "}
            <Link href="/hedge" className="text-amber underline underline-offset-4">
              Hedge my position
            </Link>
          </Empty>
        )}
      </section>
    </div>
  );
}
