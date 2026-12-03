"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { GENESIS_HASH_FOR } from "@strike/sdk";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-solflare";
import { CLUSTER, RPC_URL } from "@/lib/config";
import { type Polled, usePoll } from "@/lib/hooks";
import { type MarketView, buildViews } from "@/lib/markets";
import { fetchPmMarkets } from "@/lib/pm";
import { type LivePrice, fetchPythPrice } from "@/lib/pyth";
import { fetchStrikeMarkets } from "@/lib/strike";
import { useStrikeWallet } from "@/lib/useStrikeWallet";

type StrikeWallet = ReturnType<typeof useStrikeWallet>;

interface WalletCtx extends StrikeWallet {
  /** Raw token balances by mint (base58), for the connected wallet's SPL accounts. */
  tokens: Polled<Map<string, bigint>>;
  refreshAll: () => Promise<void>;
}

const WalletContext = createContext<WalletCtx | null>(null);
const MarketsContext = createContext<Polled<MarketView[]> | null>(null);
const PriceContext = createContext<Polled<LivePrice> | null>(null);

function parseTokenAccount(data: Uint8Array): { mint: string; amount: bigint } {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return { mint: new PublicKey(data.subarray(0, 32)).toBase58(), amount: dv.getBigUint64(64, true) };
}

function InnerProviders({ children }: { children: ReactNode }) {
  const strikeWallet = useStrikeWallet();
  const { connection, publicKey, refresh } = strikeWallet;
  const owner = publicKey?.toBase58() ?? null;
  const [clusterCheck, setClusterCheck] = useState<{ state: "checking" | "ready" | "error"; message?: string }>({
    state: "checking",
  });

  useEffect(() => {
    let active = true;
    setClusterCheck({ state: "checking" });
    connection
      .getGenesisHash()
      .then((hash) => {
        if (!active) return;
        const expected = GENESIS_HASH_FOR[CLUSTER];
        setClusterCheck(
          hash === expected
            ? { state: "ready" }
            : { state: "error", message: `Expected ${CLUSTER} genesis ${expected}, RPC returned ${hash}.` },
        );
      })
      .catch((e) => {
        if (active) setClusterCheck({ state: "error", message: `Could not verify RPC cluster: ${(e as Error).message}` });
      });
    return () => {
      active = false;
    };
  }, [connection]);

  const tokens = usePoll(owner ? `tokens:${owner}` : null, async () => {
    const res = await connection.getTokenAccountsByOwner(new PublicKey(owner!), { programId: TOKEN_PROGRAM_ID });
    const map = new Map<string, bigint>();
    for (const { account } of res.value) {
      const t = parseTokenAccount(account.data);
      map.set(t.mint, (map.get(t.mint) ?? 0n) + t.amount);
    }
    return map;
  });

  // Keep SOL / USDC balances fresh too (the hook only reads them on demand).
  const balances = usePoll(owner ? `bal:${owner}` : null, async () => {
    await refresh();
    return true;
  }, 30_000);

  const refreshTokens = tokens.refresh;
  const refreshBalances = balances.refresh;
  const refreshAll = useCallback(async () => {
    await Promise.all([refreshTokens(), refreshBalances()]);
  }, [refreshTokens, refreshBalances]);

  const markets = usePoll("markets", async () => {
    const strikes = await fetchStrikeMarkets(connection);
    const pms = strikes.length ? await fetchPmMarkets(connection, strikes.map((s) => s.account.pmMarket)) : new Map();
    return buildViews(strikes, pms);
  });

  const price = usePoll("pyth:SOL", () => fetchPythPrice(connection, "SOL"));

  const wallet = useMemo<WalletCtx>(
    () => ({
      ...strikeWallet,
      client: clusterCheck.state === "ready" ? strikeWallet.client : null,
      error: clusterCheck.state === "error" ? (clusterCheck.message ?? "RPC cluster mismatch") : strikeWallet.error,
      tokens,
      refreshAll,
    }),
    [strikeWallet, tokens, refreshAll, clusterCheck],
  );

  return (
    <WalletContext.Provider value={wallet}>
      <MarketsContext.Provider value={markets}>
        <PriceContext.Provider value={price}>
          {clusterCheck.state === "error" ? (
            <div role="alert" className="border-b border-bad/40 bg-bad/5 px-4 py-2 text-center text-xs text-bad">
              {clusterCheck.message} Trading disabled.
            </div>
          ) : null}
          {children}
        </PriceContext.Provider>
      </MarketsContext.Provider>
    </WalletContext.Provider>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  // Wallet Standard auto-detection covers installed wallets; these adapters make
  // Phantom/Solflare explicit for browsers that don't expose the standard yet.
  const wallets = useMemo(() => [new PhantomWalletAdapter(), new SolflareWalletAdapter()], []);
  return (
    <ConnectionProvider endpoint={RPC_URL}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <InnerProviders>{children}</InnerProviders>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

function need<T>(v: T | null, name: string): T {
  if (!v) throw new Error(`${name} used outside <Providers>`);
  return v;
}

export const useWallet = () => need(useContext(WalletContext), "useWallet");
export const useMarkets = () => need(useContext(MarketsContext), "useMarkets");
export const useSolPrice = () => need(useContext(PriceContext), "useSolPrice");

/** Find one market by pm-AMM address from the shared poll. */
export function useMarket(key: string): { market: MarketView | null; loading: boolean; error: string | null } {
  const m = useMarkets();
  return {
    market: m.data?.find((v) => v.key === key) ?? null,
    loading: m.loading,
    error: m.error,
  };
}

/** Re-poll markets right after a trade lands. */
export function useAfterTrade() {
  const { refreshAll } = useWallet();
  const { refresh } = useMarkets();
  return useCallback(async () => {
    await Promise.all([refreshAll(), refresh()]);
  }, [refreshAll, refresh]);
}