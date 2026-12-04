import fs from "node:fs";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  ASSETS,
  Asset,
  PM_AMM_PROGRAM_ID,
  PYTH_PUSH_ORACLE_COMPAT,
  PYTH_PUSH_ORACLE_CORE,
  PriceUpdateV2,
  GENESIS_HASH_FOR,
  StrikeIx,
  decodePriceUpdateV2,
  pythFeedAccount,
} from "@strike/sdk";
import type { KeeperEnv } from "./env";
import { log } from "./log";

// CJS-only deps (see AGENTS.md).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const anchor = require("@anchor-lang/core");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PmAmmClient } = require("@pm-amm/sdk");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const spl = require("@solana/spl-token");
const bs58 = require("bs58");
const encodeSignature = (bytes: Uint8Array): string => (bs58.encode ?? bs58.default.encode)(bytes);

export const BN = anchor.BN;

export interface SubmissionReceipt {
  signature: string;
  blockhash: string;
  lastValidBlockHeight: number;
}

export class TransactionSubmissionError extends Error {
  constructor(
    readonly submission: SubmissionReceipt,
    readonly original: unknown,
  ) {
    super(`submission ${submission.signature} unresolved: ${(original as Error)?.message ?? original}`, { cause: original });
    this.name = "TransactionSubmissionError";
  }
}

export interface SubmissionRecovery {
  state: "confirmed" | "failed" | "expired" | "pending";
  error?: unknown;
}

const RETRYABLE = /429|Too Many|timeout|timed out|ECONNRESET|fetch failed|503|502|blockhash not found|Blockhash not found|block height exceeded/i;

export function isRetryable(e: unknown): boolean {
  return RETRYABLE.test(String((e as Error)?.message ?? e));
}

export async function withRetry<T>(
  label: string,
  fn: (attempt: number) => Promise<T>,
  attempts = 4,
  baseMs = 500,
  sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)),
): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn(i);
    } catch (e) {
      last = e;
      if (!isRetryable(e) || i === attempts - 1) break;
      const wait = baseMs * 2 ** i;
      log.warn(`${label}: retry ${i + 1}/${attempts - 1} in ${wait}ms (${String((e as Error).message).slice(0, 120)})`);
      await sleep(wait);
    }
  }
  throw last;
}

export interface StrikeMarketView {
  address: PublicKey;
  pmMarket: PublicKey;
  marketId: bigint;
  feedId: string;
  strikePrice: bigint;
  strikeExpo: number;
  direction: number;
  tradingEndTs: number;
  obsStartTs: number;
  bucketSecs: number;
  bucketCount: number;
  minFilled: number;
  maxConfBps: number;
  settleGraceSecs: number;
  fallbackDelaySecs: number;
  prices: bigint[];
  publishTimes: number[];
  filledMask: bigint;
  status: number;
  settlePrice: bigint;
  winningSide: number;
}

const hex = (a: number[] | Uint8Array) => Buffer.from(a).toString("hex");

export function toView(address: PublicKey, a: any): StrikeMarketView {
  return {
    address,
    pmMarket: a.pmMarket,
    marketId: BigInt(a.marketId.toString()),
    feedId: hex(a.feedId),
    strikePrice: BigInt(a.strikePrice.toString()),
    strikeExpo: a.strikeExpo,
    direction: a.direction,
    tradingEndTs: Number(a.tradingEndTs.toString()),
    obsStartTs: Number(a.obsStartTs.toString()),
    bucketSecs: a.bucketSecs,
    bucketCount: a.bucketCount,
    minFilled: a.minFilled,
    maxConfBps: a.maxConfBps,
    settleGraceSecs: a.settleGraceSecs,
    fallbackDelaySecs: a.fallbackDelaySecs,
    prices: a.prices.map((p: { toString(): string }) => BigInt(p.toString())),
    publishTimes: a.publishTimes.map((p: { toString(): string }) => Number(p.toString())),
    filledMask: BigInt(a.filledMask.toString()),
    status: a.status,
    settlePrice: BigInt(a.settlePrice.toString()),
    winningSide: a.winningSide,
  };
}

export class Chain {
  conn: Connection;
  fallback: Connection;
  program: any;
  ix: StrikeIx;
  pm: any;

  constructor(readonly env: KeeperEnv) {
    this.conn = new Connection(env.rpcUrl, "confirmed");
    this.fallback = new Connection(env.rpcFallbackUrl, "confirmed");
    const provider = new anchor.AnchorProvider(this.conn, new anchor.Wallet(env.keeper), {
      commitment: "confirmed",
    });
    const idl = JSON.parse(fs.readFileSync(env.idlPath, "utf8"));
    this.program = new anchor.Program(idl, provider);
    this.ix = new StrikeIx(this.program, BN);
    this.pm = PmAmmClient.fromProvider(provider, PM_AMM_PROGRAM_ID, env.collateralMint);
  }

  get keeperKey() {
    return this.env.keeper.publicKey;
  }

  /** Fail closed before any write: a custom RPC hostname is not proof of cluster. */
  async assertCluster(): Promise<void> {
    const expected = GENESIS_HASH_FOR[this.env.cluster];
    const check = async (label: string, conn: Connection) => {
      const actual = await conn.getGenesisHash();
      if (actual !== expected) {
        throw new Error(`RPC cluster mismatch in ${label}: expected ${this.env.cluster} genesis ${expected}, got ${actual}`);
      }
    };
    await check("RPC_URL", this.conn);
    if (this.fallback && this.fallback !== this.conn) await check("RPC_FALLBACK_URL", this.fallback);
  }

  /** Resolve an ambiguous send without rebuilding its instruction. */
  async recoverSubmission(submission: SubmissionReceipt): Promise<SubmissionRecovery> {
    return withRetry("recover submission", async (attempt) => {
      const conn = attempt >= 2 ? this.fallback : this.conn;
      const response = await conn.getSignatureStatuses([submission.signature], { searchTransactionHistory: true });
      const status = response.value[0];
      if (status?.err) return { state: "failed", error: status.err };
      if (status && (status.confirmationStatus === "confirmed" || status.confirmationStatus === "finalized")) {
        return { state: "confirmed" };
      }
      if (!status) {
        const height = await conn.getBlockHeight("confirmed");
        if (height > submission.lastValidBlockHeight) return { state: "expired" };
      }
      return { state: "pending" };
    });
  }

  async now(): Promise<number> {
    // Chain time, not wall time: the program checks against Clock.
    return withRetry("getBlockTime", async () => {
      const slot = await this.conn.getSlot("confirmed");
      const t = await this.conn.getBlockTime(slot);
      return t ?? Math.floor(Date.now() / 1000);
    });
  }

  async exists(address: PublicKey): Promise<boolean> {
    return withRetry("getAccountInfo", async () => (await this.conn.getAccountInfo(address)) !== null);
  }

  async strikeMarkets(): Promise<StrikeMarketView[]> {
    const all = await withRetry("strikeMarket.all", () => this.program.account.strikeMarket.all());
    return (all as { publicKey: PublicKey; account: unknown }[]).map((x) => toView(x.publicKey, x.account));
  }

  /** Latest push-feed updates for an asset from both Pyth receivers (devnet sponsored feeds). */
  async feedUpdates(feedId: string): Promise<{ address: PublicKey; update: PriceUpdateV2 }[]> {
    const addrs = [PYTH_PUSH_ORACLE_COMPAT, PYTH_PUSH_ORACLE_CORE].map((p) => pythFeedAccount(feedId, 0, p));
    const infos = await withRetry("feeds", () => this.conn.getMultipleAccountsInfo(addrs));
    const out: { address: PublicKey; update: PriceUpdateV2 }[] = [];
    infos.forEach((info, i) => {
      if (!info) return;
      try {
        out.push({ address: addrs[i], update: decodePriceUpdateV2(info.data) });
      } catch {
        /* not a price update */
      }
    });
    return out;
  }

  async spot(asset: Asset): Promise<{ price: number; publishTime: number }> {
    const ups = await this.feedUpdates(ASSETS[asset].feedId);
    const best = ups.filter((u) => u.update.fullyVerified).sort((a, b) => b.update.publishTime - a.update.publishTime)[0];
    if (!best) throw new Error(`no Pyth feed for ${asset}`);
    return {
      price: Number(best.update.price) * 10 ** best.update.exponent,
      publishTime: best.update.publishTime,
    };
  }

  ata(owner: PublicKey, mint = this.env.collateralMint): PublicKey {
    return spl.getAssociatedTokenAddressSync(mint, owner, true);
  }

  createAtaIx(owner: PublicKey, mint = this.env.collateralMint): TransactionInstruction {
    return spl.createAssociatedTokenAccountIdempotentInstruction(this.keeperKey, this.ata(owner, mint), owner, mint);
  }

  async tokenBalance(owner: PublicKey): Promise<number> {
    try {
      const b = await this.conn.getTokenAccountBalance(this.ata(owner));
      return Number(b.value.uiAmount ?? 0);
    } catch {
      return 0;
    }
  }

  /**
   * Send with retry for idempotent instructions. Non-idempotent transfers/deposits
   * must pass `retry: false`; their submitted signature is logged before confirmation.
   */
  async send(
    label: string,
    ixs: TransactionInstruction[],
    cu = 400_000,
    extraSigners: Keypair[] = [],
    opts: {
      retry?: boolean;
      onSubmitted?: (submission: SubmissionReceipt) => void | Promise<void>;
      signers?: Keypair[];
      payer?: Keypair;
    } = {},
  ): Promise<string | null> {
    if (this.env.dryRun) {
      log.info(`[dry-run] ${label}: ${ixs.map((i) => describeIx(i)).join(" | ")}`);
      return null;
    }
    const payer = opts.payer ?? extraSigners[0] ?? this.env.keeper;
    return withRetry(
      label,
      async (attempt) => {
        const conn = attempt >= 2 ? this.fallback : this.conn;
        const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
        const tx = new Transaction({ feePayer: payer.publicKey, blockhash, lastValidBlockHeight });
        tx.add(
          ComputeBudgetProgram.setComputeUnitLimit({ units: cu }),
          ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 10_000 }),
          ...ixs,
        );
        const signers = new Map<PublicKey, Keypair>([[payer.publicKey, payer]]);
        for (const signer of [...extraSigners, ...(opts.signers ?? [])]) signers.set(signer.publicKey, signer);
        tx.sign(...signers.values());
        if (!tx.signature) throw new Error(`${label}: missing signature after signing`);
        const submission: SubmissionReceipt = {
          signature: encodeSignature(tx.signature),
          blockhash,
          lastValidBlockHeight,
        };
        // Persist non-idempotent intent before validator submission. A crash after
        // this point can recover by signature instead of blindly depositing again.
        await opts.onSubmitted?.(submission);
        log.info(`${label}: prepared ${submission.signature}`);
        try {
          const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 3 });
          if (sig !== submission.signature) throw new Error(`${label}: RPC returned different signature ${sig}`);
          log.info(`${label}: submitted ${sig}`);
          const res = await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
          if (res.value.err) throw new Error(`${label} failed: ${JSON.stringify(res.value.err)} ${sig}`);
          log.info(`${label}: confirmed ${sig}`);
          return sig;
        } catch (e) {
          throw new TransactionSubmissionError(submission, e);
        }
      },
      opts.retry === false ? 1 : 4,
    );
  }
}

const KNOWN: Record<string, string> = {
  [PM_AMM_PROGRAM_ID.toBase58()]: "pm-AMM",
  ComputeBudget111111111111111111111111111111: "ComputeBudget",
  "11111111111111111111111111111111": "System",
  ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL: "ATA",
};

export function describeIx(ix: TransactionInstruction): string {
  const pid = ix.programId.toBase58();
  const name = KNOWN[pid] ?? pid.slice(0, 6);
  return `${name}(${ix.keys.length} accts, ${ix.data.length}B)`;
}
