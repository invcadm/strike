import { PublicKey } from "@solana/web3.js";
import {
  PM_AMM_PROGRAM_ID as PM_AMM_ID,
  STRIKE_PROGRAM_ID as STRIKE_ID,
  PYTH_PUSH_ORACLE_COMPAT,
  PYTH_PUSH_ORACLE_CORE,
  collateralMintFor,
  type Cluster as SolanaCluster,
} from "@strike/sdk";

const clusterLabel = process.env.NEXT_PUBLIC_SOLANA_CLUSTER;
if (clusterLabel !== "devnet" && clusterLabel !== "mainnet-beta") {
  throw new Error("NEXT_PUBLIC_SOLANA_CLUSTER must be explicitly set to devnet or mainnet-beta");
}
export const CLUSTER: SolanaCluster = clusterLabel;
export const IS_MAINNET = CLUSTER === "mainnet-beta";

const configuredRpc =
  process.env.NEXT_PUBLIC_RPC_URL ?? (IS_MAINNET ? "https://api.mainnet-beta.solana.com" : "https://api.devnet.solana.com");

/**
 * The browser always talks to the same-origin `/api/rpc` proxy, so the app works
 * on localhost, preview URLs and custom domains without CORS. The server value is
 * only a fallback for SSR, which does not make RPC calls during render.
 */
const serverRpc = /^https?:\/\//i.test(configuredRpc)
  ? configuredRpc
  : IS_MAINNET
    ? "https://api.mainnet-beta.solana.com"
    : "https://api.devnet.solana.com";

export const RPC_URL = typeof window !== "undefined" ? `${window.location.origin}/api/rpc` : serverRpc;

/** Never poll the RPC faster than this. */
export const POLL_MS = 15_000;
/** Quotes older than this are refreshed before a trade can be sent. */
export const QUOTE_MAX_AGE_MS = 15_000;

export const GITHUB_URL = process.env.NEXT_PUBLIC_GITHUB_URL ?? "https://github.com/your-org/strike";

export const USDC_DECIMALS = 6;
export const USDC_UNIT = 10 ** USDC_DECIMALS;

/** Collateral for the active cluster (mock USDC on devnet, real USDC on mainnet). */
export const COLLATERAL_MINT = collateralMintFor(CLUSTER);

/** Pyth push oracle that publishes the feeds on this cluster. */
export const PUSH_ORACLE = IS_MAINNET ? PYTH_PUSH_ORACLE_CORE : PYTH_PUSH_ORACLE_COMPAT;

export { PM_AMM_ID as PM_AMM_PROGRAM_ID, STRIKE_ID as STRIKE_PROGRAM_ID };

export const solscanAccount = (addr: PublicKey | string) =>
  `https://solscan.io/account/${typeof addr === "string" ? addr : addr.toBase58()}${
    IS_MAINNET ? "" : "?cluster=devnet"
  }`;
export const solscanTx = (sig: string) => `https://solscan.io/tx/${sig}${IS_MAINNET ? "" : "?cluster=devnet"}`;
