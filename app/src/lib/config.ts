import { PublicKey } from "@solana/web3.js";
import { DEVNET_MUSDC_MINT, PM_AMM_PROGRAM_ID, STRIKE_PROGRAM_ID } from "@strike/sdk";

export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? "https://api.devnet.solana.com";

/** Never poll the RPC faster than this. */
export const POLL_MS = 15_000;
/** Quotes older than this are refreshed before a trade can be sent. */
export const QUOTE_MAX_AGE_MS = 15_000;

export const BURNER_STORAGE_KEY = "strike";
export const GITHUB_URL = process.env.NEXT_PUBLIC_GITHUB_URL ?? "https://github.com/your-org/strike";

export const USDC_DECIMALS = 6;
export const USDC_UNIT = 10 ** USDC_DECIMALS;

export { DEVNET_MUSDC_MINT as MUSDC_MINT, PM_AMM_PROGRAM_ID, STRIKE_PROGRAM_ID };

export const solscanAccount = (addr: PublicKey | string) =>
  `https://solscan.io/account/${typeof addr === "string" ? addr : addr.toBase58()}?cluster=devnet`;
export const solscanTx = (sig: string) => `https://solscan.io/tx/${sig}?cluster=devnet`;
