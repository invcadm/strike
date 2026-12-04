import fs from "node:fs";
import path from "node:path";
import { Keypair, PublicKey } from "@solana/web3.js";
import { Asset, Cluster, collateralMintFor, resolveCluster } from "@strike/sdk";

export type Series = "daily" | "fast";

export interface KeeperEnv {
  cluster: Cluster;
  rpcUrl: string;
  rpcFallbackUrl: string;
  keeper: Keypair;
  /** One-time payer for `init`; mainnet must not reuse the hot keeper. */
  initPayer: Keypair;
  /** Final Config.admin installed atomically by `init`. */
  configAdmin: PublicKey;
  /** Optional private admin key for direct pause/admin commands; multisig uses external tooling. */
  adminKeypair?: Keypair;
  collateralMint: PublicKey;
  collateralSymbol: string;
  assets: Asset[];
  series: Series;
  /** Daily expiry hour (UTC). */
  dailyHourUtc: number;
  /** Fast series market length in seconds. */
  fastDurationSecs: number;
  seedUsdc: number;
  /** Max strikes created per series (SOL budget). */
  maxStrikes: number;
  /** Lamports moved to the Strike authority PDA per market (rent for pm-AMM accounts). */
  authorityTopUpLamports: number;
  dryRun: boolean;
  observeEveryMs: number;
  settleEveryMs: number;
  monitorEveryMs: number;
  createEveryMs: number;
  createEnabled: boolean;
  idlPath: string;
  /** Authenticated Hermes endpoint for signed historical observation backfill. */
  hermesUrl?: string;
  hermesApiKey?: string;
  /** Durable non-idempotent deposit receipts; mount this path on persistent storage. */
  pendingSeedPath: string;
  /** Durable daily spend ledger; same persistent volume as pendingSeedPath. */
  spendLedgerPath: string;

  // --- settlement config (used by `init`) ---
  windowBucketSecs: number;
  windowBucketCount: number;
  windowMinFilled: number;
  maxConfBps: number;
  settleGraceSecs: number;
  fallbackDelaySecs: number;

  // --- spend ceilings (fail-closed guards) ---
  /** Hard ceiling on a single series seed, regardless of STRIKE_SEED_USDC. */
  maxSeedUsdc: number;
  /** Total USDC the keeper may seed per UTC day across all series. */
  dailySeedCapUsdc: number;
  /** Hard ceiling on the per-market authority top-up. */
  maxAuthorityTopupLamports: number;
}

const MAX_BUCKETS = 60; // mirrors logic.rs
const LAMPORTS_PER_SOL = 1_000_000_000;

function num(env: NodeJS.ProcessEnv, key: string, fallback: number): number {
  const v = env[key];
  if (v === undefined || v === "") return fallback;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`${key} must be a number, got ${JSON.stringify(v)}`);
  return n;
}

/** Fail fast: a mistyped env var must never silently loosen a safety limit. */
function assertInt(name: string, value: number, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer in [${min}, ${max}], got ${value}`);
  }
  return value;
}

/** Accepts a keypair file path, an inline JSON array, or a base58 secret. */
function loadKeypair(spec: string, root: string): Keypair {
  const trimmed = spec.trim();
  if (trimmed.startsWith("[")) {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(trimmed)));
  }
  if (!trimmed.includes("/") && !trimmed.includes("\\") && trimmed.length > 80) {
    // base58 secret
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const bs58 = require("bs58");
    const decode = bs58.decode ?? bs58.default.decode;
    return Keypair.fromSecretKey(decode(trimmed));
  }
  const p = path.isAbsolute(trimmed) ? trimmed : path.join(root, trimmed);
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
}

function resolveIdl(root: string, env: NodeJS.ProcessEnv): string {
  if (env.STRIKE_IDL) return env.STRIKE_IDL;
  const preferred = path.join(root, "idl", "strike.json");
  if (fs.existsSync(preferred)) return preferred;
  return path.join(root, "target", "idl", "strike.json");
}

/** Mainnet initialization must not retain admin/upgrade power on operational keys. */
export function assertInitKeySeparation(env: KeeperEnv): void {
  if (env.cluster !== "mainnet-beta") return;
  if (env.initPayer.publicKey.equals(env.keeper.publicKey)) {
    throw new Error("mainnet init payer must be separate from the hot keeper key");
  }
  if (env.configAdmin.equals(env.keeper.publicKey) || env.configAdmin.equals(env.initPayer.publicKey)) {
    throw new Error("mainnet Config.admin must be a cold key or multisig PDA, distinct from keeper and init payer");
  }
}

export function loadEnv(argv = process.argv.slice(2), env = process.env): KeeperEnv {
  const flag = (name: string) => argv.includes(`--${name}`);
  const opt = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const root = path.resolve(__dirname, "..", "..");
  const series = (opt("series") ?? env.STRIKE_SERIES ?? "daily") as Series;
  if (series !== "daily" && series !== "fast") throw new Error(`unknown series ${series}`);

  const rpcUrl = env.RPC_URL ?? "https://api.devnet.solana.com";
  const cluster = resolveCluster(
    env.STRIKE_CLUSTER ?? (/mainnet/i.test(rpcUrl) ? "mainnet-beta" : "devnet"),
  );
  const mainnet = cluster === "mainnet-beta";

  // Defaults mirror DEFAULT_WINDOW / FAST_WINDOW in the SDK.
  const winDefaults = series === "fast" ? { secs: 120, count: 5, min: 4 } : { secs: 120, count: 15, min: 12 };
  const windowBucketSecs = assertInt("STRIKE_BUCKET_SECS", num(env, "STRIKE_BUCKET_SECS", winDefaults.secs), 1, 86_400);
  const windowBucketCount = assertInt("STRIKE_BUCKET_COUNT", num(env, "STRIKE_BUCKET_COUNT", winDefaults.count), 1, MAX_BUCKETS);
  const windowMinFilled = assertInt("STRIKE_MIN_FILLED", num(env, "STRIKE_MIN_FILLED", winDefaults.min), 1, windowBucketCount);
  const maxConfBps = assertInt("STRIKE_MAX_CONF_BPS", num(env, "STRIKE_MAX_CONF_BPS", 25), 1, 10_000);
  const settleGraceSecs = assertInt("STRIKE_SETTLE_GRACE_SECS", num(env, "STRIKE_SETTLE_GRACE_SECS", 60), 0, 86_400);
  const fallbackDelaySecs = assertInt(
    "STRIKE_FALLBACK_DELAY_SECS",
    num(env, "STRIKE_FALLBACK_DELAY_SECS", series === "fast" ? 3_600 : 21_600),
    0,
    30 * 86_400,
  );

  // Spend ceilings. Defaults are deliberately tighter on mainnet (real money).
  const maxSeedUsdc = num(env, "STRIKE_MAX_SEED_USDC", mainnet ? series === "fast" ? 50 : 500 : 10_000);
  const dailySeedCapUsdc = num(env, "STRIKE_DAILY_SEED_CAP_USDC", mainnet ? 2_000 : 50_000);
  const maxAuthorityTopupLamports = num(env, "STRIKE_MAX_AUTHORITY_TOPUP", 0.2 * LAMPORTS_PER_SOL);
  const seedDefault = mainnet ? (series === "fast" ? 25 : 250) : series === "fast" ? 200 : 5_000;
  const seedUsdc = Number(opt("seed") ?? env.STRIKE_SEED_USDC ?? seedDefault);
  if (!Number.isFinite(seedUsdc)) throw new Error(`--seed / STRIKE_SEED_USDC must be a number`);
  if (seedUsdc > maxSeedUsdc) {
    throw new Error(`STRIKE_SEED_USDC (${seedUsdc}) exceeds STRIKE_MAX_SEED_USDC (${maxSeedUsdc})`);
  }

  const authorityTopUpLamports = num(env, "STRIKE_AUTHORITY_TOPUP", 60_000_000);
  if (authorityTopUpLamports > maxAuthorityTopupLamports) {
    throw new Error(
      `STRIKE_AUTHORITY_TOPUP (${authorityTopUpLamports}) exceeds STRIKE_MAX_AUTHORITY_TOPUP (${maxAuthorityTopupLamports})`,
    );
  }

  // Pro and Core use different entitlements today. Prefer a dedicated Core key.
  const hermesApiKey = env.PYTH_CORE_API_KEY?.trim() || env.PYTH_API_KEY?.trim() || undefined;
  const hermesUrl = env.PYTH_HERMES_URL?.trim() || (hermesApiKey ? "https://pyth.dourolabs.app/hermes" : undefined);
  if (hermesUrl && !hermesApiKey) throw new Error("PYTH_API_KEY is required when PYTH_HERMES_URL is set");

  const keeper = loadKeypair(env.KEEPER_KEYPAIR_JSON ?? env.KEEPER_KEYPAIR ?? path.join(root, "keys", "keeper.json"), root);
  const initPayer = env.STRIKE_INIT_PAYER_KEYPAIR_JSON
    ? loadKeypair(env.STRIKE_INIT_PAYER_KEYPAIR_JSON, root)
    : keeper;
  const configAdmin = new PublicKey(env.STRIKE_CONFIG_ADMIN ?? keeper.publicKey.toBase58());
  const adminKeypair = env.STRIKE_ADMIN_KEYPAIR_JSON ? loadKeypair(env.STRIKE_ADMIN_KEYPAIR_JSON, root) : undefined;

  return {
    cluster,
    rpcUrl,
    rpcFallbackUrl:
      env.RPC_FALLBACK_URL ?? (mainnet ? "https://api.mainnet-beta.solana.com" : "https://api.devnet.solana.com"),
    keeper,
    initPayer,
    configAdmin,
    adminKeypair,
    collateralMint: new PublicKey(env.COLLATERAL_MINT ?? collateralMintFor(cluster).toBase58()),
    collateralSymbol: mainnet ? "USDC" : "mUSDC",
    assets: (opt("assets") ?? env.STRIKE_ASSETS ?? "SOL").split(",") as Asset[],
    series,
    dailyHourUtc: Number(env.STRIKE_DAILY_HOUR_UTC ?? 20),
    fastDurationSecs: Number(env.STRIKE_FAST_SECS ?? 600),
    seedUsdc,
    maxStrikes: Number(env.STRIKE_MAX_STRIKES ?? 4),
    authorityTopUpLamports,
    dryRun: flag("dry-run") || env.DRY_RUN === "1",
    observeEveryMs: 10_000,
    settleEveryMs: 30_000,
    monitorEveryMs: 60_000,
    createEveryMs: series === "fast" ? 60_000 : 300_000,
    createEnabled: env.STRIKE_CREATE_ENABLED !== "0" && !flag("no-create"),
    idlPath: resolveIdl(root, env),
    hermesUrl,
    hermesApiKey,
    pendingSeedPath: env.STRIKE_PENDING_SEEDS_PATH ?? path.join(root, "keeper", ".pending-seeds.json"),
    spendLedgerPath: env.STRIKE_SPEND_LEDGER_PATH ?? path.join(root, "keeper", ".spend-ledger.json"),
    windowBucketSecs,
    windowBucketCount,
    windowMinFilled,
    maxConfBps,
    settleGraceSecs,
    fallbackDelaySecs,
    maxSeedUsdc,
    dailySeedCapUsdc,
    maxAuthorityTopupLamports,
  };
}