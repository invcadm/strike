"use client";
import { useCallback, useEffect, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { type SwapDirection, mapAnchorError } from "@pm-amm/sdk";
import { useAfterTrade, useWallet } from "@/components/providers";
import { QUOTE_MAX_AGE_MS } from "./config";
import { usePoll } from "./hooks";
import { fetchPmMarket } from "./pm";
import { type Pool, poolAt } from "./quote";

export type TxState =
  | { kind: "idle" }
  | { kind: "pending"; label: string }
  | { kind: "done"; sig: string; label: string }
  | { kind: "slippage" }
  | { kind: "error"; msg: string };

function friendly(e: unknown): { slippage: boolean; msg: string } {
  const mapped = mapAnchorError(e);
  if (mapped?.name === "SlippageExceeded" || mapped?.name === "InsufficientOutput") return { slippage: true, msg: "" };
  const raw = e instanceof Error ? e.message : String(e);
  if (mapped) return { slippage: false, msg: `${mapped.name}${mapped.msg ? `: ${mapped.msg}` : ""}` };
  if (/insufficient (lamports|funds)|debit an account/i.test(raw))
    return { slippage: false, msg: "Not enough devnet SOL for fees. The faucet tops up once per hour." };
  if (/blockhash|block height exceeded|timed? ?out/i.test(raw))
    return { slippage: false, msg: "The transaction expired before it landed. Try again." };
  return { slippage: false, msg: raw.split("\n")[0].slice(0, 180) };
}

/** Signs with the burner. Never throws: the outcome lands in `state`. */
export function useTx() {
  const { client } = useWallet();
  const after = useAfterTrade();
  const [state, setState] = useState<TxState>({ kind: "idle" });

  const run = useCallback(
    async (label: string, send: () => Promise<string>) => {
      if (!client) {
        setState({ kind: "error", msg: "Wallet is still being set up." });
        return false;
      }
      setState({ kind: "pending", label });
      try {
        const sig = await send();
        setState({ kind: "done", sig, label });
        void after();
        return true;
      } catch (e) {
        console.error(e);
        const f = friendly(e);
        setState(f.slippage ? { kind: "slippage" } : { kind: "error", msg: f.msg });
        return false;
      }
    },
    [client, after],
  );

  const swap = useCallback(
    (market: PublicKey, direction: SwapDirection, amountIn: number, minOut: number, label: string) =>
      run(label, () => client!.send.swap(market, direction, Math.floor(amountIn), Math.floor(minOut))),
    [client, run],
  );

  const claim = useCallback(
    (market: PublicKey) => run("Claim", () => client!.send.claimWinnings(market)),
    [client, run],
  );

  return { state, setState, swap, claim, ready: !!client };
}

/**
 * One pm-AMM market polled on its own (15s) so quotes are never older than 15s.
 * `pool(now)` projects the reserves onto the curve at `now`.
 */
export function useLivePool(key: string | null) {
  const { connection } = useWallet();
  const polled = usePoll(key ? `pm:${key}` : null, () => fetchPmMarket(connection, new PublicKey(key!)));
  const pm = polled.data ?? null;
  const ageMs = pm ? Date.now() - pm.fetchedAt : Infinity;
  const stale = ageMs > QUOTE_MAX_AGE_MS;
  const { refresh } = polled;

  // Re-quote as soon as the shown quote passes 15s (e.g. after the tab was hidden).
  useEffect(() => {
    if (!key || !pm) return;
    const id = setInterval(() => {
      if (!document.hidden && Date.now() - pm.fetchedAt > QUOTE_MAX_AGE_MS) void refresh();
    }, 1000);
    return () => clearInterval(id);
  }, [key, pm, refresh]);

  const pool = useCallback(
    (nowSecs: number): Pool | null =>
      pm && pm.lZero > 0 ? poolAt(pm.reserveYes, pm.reserveNo, pm.lZero, pm.endTs, pm.lastAccrualTs, nowSecs) : null,
    [pm],
  );

  return { pm, pool, ageMs, stale, loading: polled.loading, error: polled.error, refresh };
}
