import { Connection, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { COLLATERAL_MINT, STRIKE_PROGRAM_ID } from "./config";
import type { PmMarketState } from "./pm";

/** Read amounts straight out of account data (no extra RPC per field). */
export function tokenAmount(data: Buffer): bigint {
  return data.readBigUInt64LE(64); // token account: amount at offset 64
}

export function mintSupply(data: Buffer): bigint {
  return data.readBigUInt64LE(36); // mint: supply at offset 36
}

const ui = (raw: bigint, decimals = 6) => Number(raw) / 10 ** decimals;

export interface ActivityStats {
  /** USDC currently locked in pm-AMM vaults for Strike markets. */
  liquidity: number;
  /** YES + NO tokens outstanding across those markets. */
  openInterest: number;
  /** Creator fees accrued to the Strike PDA's token account. */
  fees: number;
  marketsCounted: number;
  fetchedAt: number;
}

/** One batched read: vault balances, mint supplies and the fee account. */
export async function fetchActivity(connection: Connection, pms: PmMarketState[]): Promise<ActivityStats> {
  const authority = PublicKey.findProgramAddressSync([new TextEncoder().encode("authority")], STRIKE_PROGRAM_ID)[0];
  const feeAta = getAssociatedTokenAddressSync(COLLATERAL_MINT, authority, true);

  const vaults = pms.map((p) => p.vault);
  const mints = pms.flatMap((p) => [p.yesMint, p.noMint]);
  const keys = [...vaults, ...mints, feeAta];

  const infos = keys.length ? await connection.getMultipleAccountsInfo(keys) : [];
  let liquidity = 0;
  let openInterest = 0;
  for (let i = 0; i < pms.length; i++) {
    const v = infos[i];
    if (v) liquidity += ui(tokenAmount(Buffer.from(v.data)));
    const y = infos[vaults.length + i * 2];
    const n = infos[vaults.length + i * 2 + 1];
    if (y) openInterest += ui(mintSupply(Buffer.from(y.data)));
    if (n) openInterest += ui(mintSupply(Buffer.from(n.data)));
  }
  const feeInfo = infos[keys.length - 1];
  return {
    liquidity,
    openInterest,
    fees: feeInfo ? ui(tokenAmount(Buffer.from(feeInfo.data))) : 0,
    marketsCounted: pms.length,
    fetchedAt: Date.now(),
  };
}