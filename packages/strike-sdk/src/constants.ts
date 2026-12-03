import { PublicKey } from "@solana/web3.js";

export const STRIKE_PROGRAM_ID = new PublicKey("7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC");
export const PM_AMM_PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
export const DEVNET_MUSDC_MINT = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
/** Real USDC (Circle) on mainnet-beta. */
export const USDC_MINT_MAINNET = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
export const TOKEN_METADATA_PROGRAM_ID = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");

export type Cluster = "devnet" | "mainnet-beta";

/** Canonical cluster genesis hashes. RPC endpoints must prove their cluster before writes. */
export const GENESIS_HASH_FOR: Record<Cluster, string> = {
  devnet: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",
  "mainnet-beta": "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
};

/** Collateral mint for a cluster. pm-AMM uses the same program id on both. */
export const collateralMintFor = (cluster: Cluster): PublicKey =>
  cluster === "mainnet-beta" ? USDC_MINT_MAINNET : DEVNET_MUSDC_MINT;

/**
 * Fail closed: only a cluster explicitly labelled "mainnet-beta" is mainnet.
 * Anything else (devnet, localnet, undefined) resolves to devnet.
 */
export const resolveCluster = (label: string | undefined): Cluster =>
  label === "mainnet-beta" || label === "mainnet" ? "mainnet-beta" : "devnet";

/** Pyth Core receiver (upgraded in place Aug 2026). */
export const PYTH_RECEIVER_CORE = new PublicKey("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");
/** Pyth Core Compatible receiver; its push feeds update SOL/ETH/BTC on devnet. */
export const PYTH_RECEIVER_COMPAT = new PublicKey("rec2HHDDnjLfj4kE7VyEtFA1HPGQLK33259532cRyHp");
export const PYTH_PUSH_ORACLE_CORE = new PublicKey("pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT");
export const PYTH_PUSH_ORACLE_COMPAT = new PublicKey("pyt2F414BA6dPttK6RddPZUdHfapoBN24GL5wbrPCou");

export type Asset = "SOL" | "ETH" | "BTC";

export interface AssetConfig {
  symbol: Asset;
  feedId: string; // 32-byte hex, no 0x
  /** Pyth exponent for the feed; strikes are stored at the same exponent. */
  expo: number;
  /** Strike rounding tick in USD. */
  tick: number;
  /** Annualized volatility used for seed pricing (MVP constant, documented). */
  sigma: number;
  decimals: number;
}

export const ASSETS: Record<Asset, AssetConfig> = {
  SOL: {
    symbol: "SOL",
    feedId: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
    expo: -8,
    tick: 0.5,
    sigma: 0.75,
    decimals: 2,
  },
  ETH: {
    symbol: "ETH",
    feedId: "ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace",
    expo: -8,
    tick: 10,
    sigma: 0.6,
    decimals: 0,
  },
  BTC: {
    symbol: "BTC",
    feedId: "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43",
    expo: -8,
    tick: 250,
    sigma: 0.5,
    decimals: 0,
  },
};

export const DIRECTION_BELOW = 0;
export const DIRECTION_ABOVE = 1;
export type Direction = typeof DIRECTION_BELOW | typeof DIRECTION_ABOVE;

export const SIDE_YES = 1;
export const SIDE_NO = 2;

export const STATUS_OPEN = 0;
export const STATUS_SETTLED = 1;
export const STATUS_FALLBACK_SETTLED = 2;
