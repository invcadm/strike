"use client";
/**
 * React hook: a funded devnet burner wallet + a signing pm-AMM client.
 *
 *   const { client, publicKey, balances, status, error, refresh } = useBurnerWallet();
 *   await client?.send.swap(market, "usdcToYes", 5_000_000, minOut);
 *   refresh();
 *
 * See burner.ts for the DEVNET-ONLY caveat.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import type { PmAmmClient } from "@pm-amm/sdk";
import {
  DEVNET,
  type Balances,
  createBurnerClient,
  ensureFunded,
  exportBurner,
  getBalances,
  importBurner,
  loadOrCreateBurner,
  resetBurner,
} from "./burner";

export type BurnerStatus = "loading" | "funding" | "ready" | "error";
export type DripStatus = "idle" | "requesting" | "done" | "failed";

/** Ask the app's devnet SOL drip for fee money (see app/src/app/api/drip). */
async function requestSolDrip(wallet: PublicKey): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch("/api/drip", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ wallet: wallet.toBase58() }),
    });
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    return { ok: res.ok && body.ok === true, error: body.error };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export function useBurnerWallet(opts: { storageKey?: string; rpc?: string } = {}) {
  const { storageKey, rpc = DEVNET.rpc } = opts;
  const connection = useMemo(() => new Connection(rpc, "confirmed"), [rpc]);
  const [keypair, setKeypair] = useState<Keypair | null>(null);
  const [balances, setBalances] = useState<Balances | null>(null);
  const [status, setStatus] = useState<BurnerStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [dripStatus, setDripStatus] = useState<DripStatus>("idle");
  const [dripError, setDripError] = useState<string | null>(null);

  // localStorage only exists in the browser: create/load after mount (SSR-safe).
  useEffect(() => setKeypair(loadOrCreateBurner(storageKey)), [storageKey]);

  const client: PmAmmClient | null = useMemo(
    () => (keypair ? createBurnerClient(connection, keypair) : null),
    [connection, keypair],
  );

  // Fund on first load (and whenever the wallet changes), if it is low.
  useEffect(() => {
    if (!keypair) return;
    let cancelled = false;
    setStatus("funding");
    ensureFunded(connection, keypair.publicKey)
      .then(async ({ balances, fund }) => {
        if (cancelled) return;
        setBalances(balances);
        const empty = balances.sol === 0 || balances.usdc === 0;
        if (fund && !fund.funded && empty) {
          setError(fund.reason);
          setStatus("error");
          return;
        }
        setError(null);
        setStatus("ready");

        // The pm-AMM faucet no longer sends SOL, so a fresh burner cannot pay fees.
        // Top it up from the app's own devnet drip (best effort; the UI links to the faucet).
        if (balances.sol < 0.008) {
          setDripStatus("requesting");
          const drip = await requestSolDrip(keypair.publicKey);
          if (cancelled) return;
          setDripStatus(drip.ok ? "done" : "failed");
          setDripError(drip.ok ? null : (drip.error ?? "Test SOL unavailable"));
          if (drip.ok) setBalances(await getBalances(connection, keypair.publicKey));
        }
      })
      .catch((e) => {
        if (cancelled) return;
        setError((e as Error).message);
        setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [connection, keypair]);

  /** Re-read balances (call after a trade). */
  const refresh = useCallback(async () => {
    if (keypair) setBalances(await getBalances(connection, keypair.publicKey));
  }, [connection, keypair]);

  return {
    publicKey: keypair?.publicKey ?? null,
    client,
    connection,
    balances,
    status,
    error,
    refresh,
    dripStatus,
    dripError,
    /** Manual retry of the devnet SOL top-up (e.g. after the daily budget refills). */
    requestSol: useCallback(async () => {
      if (!keypair) return;
      setDripStatus("requesting");
      const drip = await requestSolDrip(keypair.publicKey);
      setDripStatus(drip.ok ? "done" : "failed");
      setDripError(drip.ok ? null : (drip.error ?? "Test SOL unavailable"));
      if (drip.ok) setBalances(await getBalances(connection, keypair.publicKey));
    }, [connection, keypair]),
    /** Base58 secret, e.g. for a "copy my wallet" button. */
    exportKey: () => exportBurner(storageKey),
    /** Switch to an exported wallet (e.g. the same user on another device). */
    importKey: (secret: string) => setKeypair(importBurner(secret, storageKey)),
    /** Drop this wallet and start over with a new, freshly funded one. */
    reset: () => {
      resetBurner(storageKey);
      setKeypair(loadOrCreateBurner(storageKey));
    },
  };
}
