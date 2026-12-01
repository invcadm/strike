import { PublicKey } from "@solana/web3.js";
import {
  PM_AMM_PROGRAM_ID,
  PYTH_PUSH_ORACLE_COMPAT,
  STRIKE_PROGRAM_ID,
  TOKEN_METADATA_PROGRAM_ID,
} from "./constants";

const enc = (s: string) => new TextEncoder().encode(s);

export function u64Le(n: bigint): Uint8Array {
  const b = new Uint8Array(8);
  let x = BigInt.asUintN(64, n);
  for (let i = 0; i < 8; i++) {
    b[i] = Number(x & 0xffn);
    x >>= 8n;
  }
  return b;
}

export function hexToBytes(hex: string): Uint8Array {
  const h = hex.startsWith("0x") ? hex.slice(2) : hex;
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function bytesToHex(b: Uint8Array): string {
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

const pda = (seeds: Uint8Array[], program: PublicKey) => PublicKey.findProgramAddressSync(seeds, program)[0];

export const configPda = (program = STRIKE_PROGRAM_ID) => pda([enc("config")], program);
export const authorityPda = (program = STRIKE_PROGRAM_ID) => pda([enc("authority")], program);
export const strikeMarketPda = (pmMarket: PublicKey, program = STRIKE_PROGRAM_ID) =>
  pda([enc("strike"), pmMarket.toBytes()], program);

export const pmMarketPda = (marketId: bigint, program = PM_AMM_PROGRAM_ID) =>
  pda([enc("market"), u64Le(marketId)], program);
export const yesMintPda = (market: PublicKey, program = PM_AMM_PROGRAM_ID) =>
  pda([enc("yes_mint"), market.toBytes()], program);
export const noMintPda = (market: PublicKey, program = PM_AMM_PROGRAM_ID) =>
  pda([enc("no_mint"), market.toBytes()], program);
export const vaultPda = (market: PublicKey, program = PM_AMM_PROGRAM_ID) =>
  pda([enc("vault"), market.toBytes()], program);
export const metadataPda = (mint: PublicKey) =>
  pda([enc("metadata"), TOKEN_METADATA_PROGRAM_ID.toBytes(), mint.toBytes()], TOKEN_METADATA_PROGRAM_ID);

/** Pyth push-oracle price feed account (fixed address per feed id + shard). */
export function pythFeedAccount(feedIdHex: string, shard = 0, pushOracle = PYTH_PUSH_ORACLE_COMPAT): PublicKey {
  const s = new Uint8Array(2);
  s[0] = shard & 0xff;
  s[1] = (shard >> 8) & 0xff;
  return pda([s, hexToBytes(feedIdHex)], pushOracle);
}
