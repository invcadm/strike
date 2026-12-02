import fs from "node:fs";
import path from "node:path";
import { Keypair, PublicKey } from "@solana/web3.js";
import { Asset, DEVNET_MUSDC_MINT } from "@strike/sdk";

export type Series = "daily" | "fast";

export interface KeeperEnv {
  rpcUrl: string;
  rpcFallbackUrl: string;
  keeper: Keypair;
  collateralMint: PublicKey;
  assets: Asset[];
  series: Series;
  /** Daily expiry hour (UTC). */
  dailyHourUtc: number;
  /** Fast series market length in seconds. */
  fastDurationSecs: number;
  seedUsdc: number;
  /** Lamports moved to the Strike authority PDA per market (rent for pm-AMM accounts). */
  authorityTopUpLamports: number;
  dryRun: boolean;
  observeEveryMs: number;
  settleEveryMs: number;
  monitorEveryMs: number;
  createEveryMs: number;
  createEnabled: boolean;
  idlPath: string;
}

function loadKeypair(p: string): Keypair {
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
}

export function loadEnv(argv = process.argv.slice(2), env = process.env): KeeperEnv {
  const flag = (name: string) => argv.includes(`--${name}`);
  const opt = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const root = path.resolve(__dirname, "..", "..");
  const series = (opt("series") ?? env.STRIKE_SERIES ?? "daily") as Series;
  return {
    rpcUrl: env.RPC_URL ?? "https://api.devnet.solana.com",
    rpcFallbackUrl: env.RPC_FALLBACK_URL ?? "https://api.devnet.solana.com",
    keeper: loadKeypair(env.KEEPER_KEYPAIR ?? path.join(root, "keys", "keeper.json")),
    collateralMint: new PublicKey(env.COLLATERAL_MINT ?? DEVNET_MUSDC_MINT.toBase58()),
    assets: (opt("assets") ?? env.STRIKE_ASSETS ?? "SOL").split(",") as Asset[],
    series,
    dailyHourUtc: Number(env.STRIKE_DAILY_HOUR_UTC ?? 20),
    fastDurationSecs: Number(env.STRIKE_FAST_SECS ?? 600),
    seedUsdc: Number(opt("seed") ?? env.STRIKE_SEED_USDC ?? (series === "fast" ? 200 : 5000)),
    authorityTopUpLamports: Number(env.STRIKE_AUTHORITY_TOPUP ?? 60_000_000),
    dryRun: flag("dry-run") || env.DRY_RUN === "1",
    observeEveryMs: 10_000,
    settleEveryMs: 30_000,
    monitorEveryMs: 60_000,
    createEveryMs: series === "fast" ? 60_000 : 300_000,
  createEnabled: !flag("no-create"),
    idlPath: env.STRIKE_IDL ?? path.join(root, "target", "idl", "strike.json"),
  };
}
