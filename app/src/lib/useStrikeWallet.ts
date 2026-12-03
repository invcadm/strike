"use client";
/**
 * Real-wallet bridge. Wraps @solana/wallet-adapter so the rest of the app keeps
 * the small shape it already uses (publicKey, client, balances, status, refresh).
 *
 * The old burner (localStorage keypair) is gone: on mainnet the key never leaves
 * the user's wallet, and every transaction is signed there.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useConnection, useWallet as useAdapterWallet } from "@solana/wallet-adapter-react";
import { AnchorProvider } from "@anchor-lang/core";
import { type Transaction, type VersionedTransaction } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { PmAmmClient } from "@pm-amm/sdk";
import { COLLATERAL_MINT, PM_AMM_PROGRAM_ID } from "./config";
import { trackSubmittedTransactions } from "./submitted";

export interface Balances {
  sol: number;
  usdc: number;
}

export type WalletStatus = "disconnected" | "loading" | "ready" | "error";

export function useStrikeWallet() {
  const { connection } = useConnection();
  const adapter = useAdapterWallet();
  const { publicKey, connected, connecting, disconnecting, disconnect, wallet } = adapter;

  const [balances, setBalances] = useState<Balances | null>(null);
  const [status, setStatus] = useState<WalletStatus>("disconnected");
  const [error, setError] = useState<string | null>(null);

  // A minimal Anchor wallet over the adapter. Methods are wrapped so `this` is preserved.
  const client = useMemo(() => {
    if (!publicKey || !adapter.signTransaction) return null;
    const walletShim = {
      publicKey,
      signTransaction: <T extends Transaction | VersionedTransaction>(tx: T) => adapter.signTransaction!(tx),
      signAllTransactions: <T extends Transaction | VersionedTransaction>(txs: T[]) =>
        adapter.signAllTransactions!(txs),
    };
    const provider = new AnchorProvider(connection, walletShim, { commitment: "confirmed" });
    trackSubmittedTransactions(provider);
    return PmAmmClient.fromProvider(provider, PM_AMM_PROGRAM_ID, COLLATERAL_MINT);
  }, [connection, publicKey, adapter]);

  const refresh = useCallback(async () => {
    if (!publicKey) {
      setBalances(null);
      setStatus(connecting ? "loading" : "disconnected");
      return;
    }
    try {
      const ata = getAssociatedTokenAddressSync(COLLATERAL_MINT, publicKey);
      const [lamports, usdc] = await Promise.all([
        connection.getBalance(publicKey),
        connection
          .getTokenAccountBalance(ata)
          .then((b) => Number(b.value.uiAmount ?? 0))
          .catch(() => 0),
      ]);
      setBalances({ sol: lamports / 1_000_000_000, usdc });
      setStatus("ready");
      setError(null);
    } catch (e) {
      setError((e as Error).message);
      setStatus("error");
    }
  }, [connection, publicKey, connecting]);

  useEffect(() => {
    if (!publicKey) {
      setBalances(null);
      setError(null);
      setStatus(connecting ? "loading" : "disconnected");
      return;
    }
    setStatus("loading");
    void refresh();
  }, [publicKey, connecting, refresh]);

  return {
    // app-facing shape
    publicKey: publicKey ?? null,
    connection,
    client,
    balances,
    status,
    error,
    refresh,
    // adapter controls (used by the wallet chip)
    connected,
    connecting,
    disconnecting,
    disconnect,
    walletName: wallet?.adapter.name ?? null,
  };
}