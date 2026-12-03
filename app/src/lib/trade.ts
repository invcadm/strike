"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { type SwapDirection, mapAnchorError } from "@pm-amm/sdk";
import { useAfterTrade, useWallet } from "@/components/providers";
import { CLUSTER, QUOTE_MAX_AGE_MS } from "./config";
import { usePoll } from "./hooks";
import { fetchPmMarket } from "./pm";
import { type Pool, poolAt } from "./quote";
import { SubmittedTransactionError, type SubmittedTransaction } from "./submitted";
import {
  PENDING_TX_EVENT,
  clearPendingTransaction,
  loadPendingTransaction,
  savePendingTransaction,
} from "./pending";

export type TxState =
  | { kind: "idle" }
  | { kind: "pending"; label: string }
  | { kind: "uncertain"; label: string; submission: SubmittedTransaction }
  | { kind: "done"; sig: string; label: string }
  | { kind: "slippage" }
  | { kind: "error"; msg: string };

/** Synchronous lock shared by every panel using the same wallet client. */
export class TxGate {
  private locked = false;

  acquire(): boolean {
    if (this.locked) return false;
    this.locked = true;
    return true;
  }

  release(): void {
    this.locked = false;
  }
}

const gates = new WeakMap<object, TxGate>();

/** Only an absent transaction can be declared expired; processed may still confirm. */
export function isExpiredWithoutResult(status: unknown, blockHeight: number, lastValidBlockHeight: number): boolean {
  return !status && blockHeight > lastValidBlockHeight;
}

function gateFor(client: object): TxGate {
  let gate = gates.get(client);
  if (!gate) {
    gate = new TxGate();
    gates.set(client, gate);
  }
  return gate;
}

function friendly(e: unknown): { slippage: boolean; msg: string; definite: boolean } {
  const mapped = mapAnchorError(e);
  if (mapped?.name === "SlippageExceeded" || mapped?.name === "InsufficientOutput")
    return { slippage: true, msg: "", definite: true };
  const raw = e instanceof Error ? e.message : String(e);
  if (mapped) return { slippage: false, msg: `${mapped.name}${mapped.msg ? `: ${mapped.msg}` : ""}`, definite: true };
  if (/insufficient (lamports|funds)|debit an account/i.test(raw))
    return { slippage: false, msg: "Not enough SOL for fees.", definite: true };
  if (/blockhash|block height exceeded|timed? ?out/i.test(raw))
    return { slippage: false, msg: "The transaction expired before it landed. Check its status before retrying.", definite: false };
  return { slippage: false, msg: raw.split("\n")[0].slice(0, 180), definite: false };
}

/** Signs with the connected wallet. Never throws: the outcome lands in `state`. */
export function useTx() {
  const { client, connection, publicKey } = useWallet();
  const after = useAfterTrade();
  const [state, setState] = useState<TxState>({ kind: "idle" });
  const [recoveryChecked, setRecoveryChecked] = useState(false);
  const sequence = useRef(0);
  const owner = publicKey?.toBase58() ?? "";

  useEffect(() => {
    sequence.current += 1;
    setRecoveryChecked(false);
    const sync = () => {
      const pending = owner ? loadPendingTransaction(owner) : null;
      setState(pending ? { kind: "uncertain", label: pending.label, submission: pending.submission } : { kind: "idle" });
      setRecoveryChecked(true);
    };
    sync();
    window.addEventListener(PENDING_TX_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(PENDING_TX_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [client, owner]);

  const resolveSubmission = useCallback(
    async (submission: SubmittedTransaction, label: string, id: number, original?: unknown): Promise<boolean> => {
      const uncertain = () => {
        savePendingTransaction({ owner, label, submission });
        if (sequence.current === id) setState({ kind: "uncertain", label, submission });
        return false;
      };
      try {
        const response = await connection.getSignatureStatuses([submission.signature], { searchTransactionHistory: true });
        const status = response.value[0];
        if (status?.err) {
          clearPendingTransaction(owner, submission.signature);
          if (sequence.current !== id) return false;
          const f = original ? friendly(original) : null;
          setState({
            kind: "error",
            msg: f?.definite ? f.msg : `Transaction failed on-chain: ${JSON.stringify(status.err).slice(0, 160)}`,
          });
          return false;
        }
        if (status && (status.confirmationStatus === "confirmed" || status.confirmationStatus === "finalized")) {
          clearPendingTransaction(owner, submission.signature);
          if (sequence.current === id) setState({ kind: "done", sig: submission.signature, label });
          void after();
          return true;
        }
        const height = await connection.getBlockHeight("confirmed");
        if (isExpiredWithoutResult(status, height, submission.lastValidBlockHeight)) {
          clearPendingTransaction(owner, submission.signature);
          if (sequence.current === id)
            setState({ kind: "error", msg: "Transaction expired without a confirmed result. It is safe to retry." });
          return false;
        }
        return uncertain();
      } catch {
        return uncertain();
      }
    },
    [after, connection, owner],
  );

  const run = useCallback(
    async (label: string, send: () => Promise<string>) => {
      if (!client) {
        setState({ kind: "error", msg: "Wallet is still being set up or RPC cluster is unverified." });
        return false;
      }
      if (typeof navigator === "undefined" || !navigator.locks?.request) {
        setState({ kind: "error", msg: "This browser cannot lock transactions across tabs. Use a current browser before trading." });
        return false;
      }
      // Web Locks makes pending check + wallet signing atomic across same-origin tabs.
      // Do not queue: a later automatic submission could use this stale quote.
      const outcome = await navigator.locks.request(
        `strike-transaction:${CLUSTER}:${owner}`,
        { mode: "exclusive", ifAvailable: true },
        async () => {
          const existing = loadPendingTransaction(owner);
          if (existing) {
            setState({ kind: "uncertain", label: existing.label, submission: existing.submission });
            return false;
          }
          const gate = gateFor(client);
          if (!gate.acquire()) return false;
          const id = ++sequence.current;
          setState({ kind: "pending", label });
          try {
            const sig = await send();
            if (sequence.current === id) setState({ kind: "done", sig, label });
            void after();
            return true;
          } catch (e) {
            console.error(e);
            if (e instanceof SubmittedTransactionError) {
              const f = friendly(e.original);
              if (f.definite) {
                clearPendingTransaction(owner, e.submission.signature);
                if (sequence.current === id) setState(f.slippage ? { kind: "slippage" } : { kind: "error", msg: f.msg });
                return false;
              }
              savePendingTransaction({ owner, label, submission: e.submission });
              return resolveSubmission(e.submission, label, id, e.original);
            }
            const f = friendly(e);
            if (sequence.current === id) setState(f.slippage ? { kind: "slippage" } : { kind: "error", msg: f.msg });
            return false;
          } finally {
            gate.release();
          }
        },
      );
      if (outcome === null) {
        setState({ kind: "error", msg: "Another tab is submitting a transaction. Review its status before retrying." });
        return false;
      }
      return outcome;
    },
    [after, client, owner, resolveSubmission],
  );

  const swap = useCallback(
    (market: PublicKey, direction: SwapDirection, amountIn: number, minOut: number, label: string) =>
      run(label, () => client!.send.swap(market, direction, Math.floor(amountIn), Math.floor(minOut))),
    [client, run],
  );

  const claim = useCallback((market: PublicKey) => run("Claim", () => client!.send.claimWinnings(market)), [client, run]);

  const recover = useCallback(async () => {
    if (state.kind !== "uncertain") return;
    await resolveSubmission(state.submission, state.label, sequence.current);
  }, [resolveSubmission, state]);

  return {
    state,
    setState,
    swap,
    claim,
    recover,
    ready: !!client && recoveryChecked,
    busy: state.kind === "pending" || state.kind === "uncertain",
  };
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
