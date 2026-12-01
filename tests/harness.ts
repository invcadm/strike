import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { Clock, FailedTransactionMetadata, LiteSVM, TransactionMetadata } from "litesvm";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  ASSETS,
  PM_AMM_PROGRAM_ID,
  PRICE_UPDATE_V2_DISCRIMINATOR,
  PYTH_RECEIVER_COMPAT,
  STRIKE_PROGRAM_ID,
  StrikeIx,
  TOKEN_METADATA_PROGRAM_ID,
  hexToBytes,
} from "@strike/sdk";

// @anchor-lang/core and @pm-amm/sdk must be loaded as CJS (see AGENTS.md).
const require = createRequire(import.meta.url);
const anchor = require("@anchor-lang/core");
const { PmAmmClient } = require("@pm-amm/sdk");
const spl = require("@solana/spl-token");

export const { BN } = anchor;
export const ROOT = path.resolve(__dirname, "..");
export const PROTOCOL_DAO = new PublicKey("4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph");
export const SOL_FEED = ASSETS.SOL.feedId;
export const ETH_FEED = ASSETS.ETH.feedId;
export const USDC = 1_000_000n;
export const T0 = 1_800_000_000;

export type TxResult = TransactionMetadata | FailedTransactionMetadata;

export function loadStrikeIdl() {
  const p = path.join(ROOT, "target", "idl", "strike.json");
  if (!fs.existsSync(p)) throw new Error(`missing ${p}: run anchor build first`);
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

const trace = (s: string) => process.env.TRACE && fs.writeSync(2, `[trace] ${s}\n`);

export class Harness {
  svm: LiteSVM;
  admin = Keypair.generate();
  keeper = Keypair.generate();
  mint = Keypair.generate();
  strikeProgram: any;
  ix: StrikeIx;
  pm: any;
  priceAccounts = 0;

  constructor() {
    trace("new svm");
    this.svm = new LiteSVM();
    this.svm.addProgramFromFile(STRIKE_PROGRAM_ID, path.join(ROOT, "target", "deploy", "strike.so"));
    this.svm.addProgramFromFile(PM_AMM_PROGRAM_ID, path.join(ROOT, "tests", "fixtures", "pm_amm.so"));
    this.svm.addProgramFromFile(
      TOKEN_METADATA_PROGRAM_ID,
      path.join(ROOT, "tests", "fixtures", "mpl_token_metadata.so"),
    );
    trace("programs loaded");
    const conn = new Connection("http://127.0.0.1:1");
    const provider = new anchor.AnchorProvider(conn, new anchor.Wallet(this.admin), {});
    this.strikeProgram = new anchor.Program(loadStrikeIdl(), provider);
    this.ix = new StrikeIx(this.strikeProgram, BN);
    this.pm = PmAmmClient.readOnly(conn, PM_AMM_PROGRAM_ID, this.mint.publicKey);

    trace("clients ready");
    for (const kp of [this.admin, this.keeper]) this.svm.airdrop(kp.publicKey, 100_000_000_000n);
    trace("airdropped");
    this.warp(T0);
    trace("warped");
    this.createMint();
    trace("mint");
    this.createAta(PROTOCOL_DAO);
  }

  // ---------- clock ----------
  now(): number {
    return Number(this.svm.getClock().unixTimestamp);
  }

  warp(ts: number) {
    const c = this.svm.getClock();
    this.svm.setClock(new Clock(c.slot + 1n, c.epochStartTimestamp, c.epoch, c.leaderScheduleEpoch, BigInt(ts)));
  }

  // ---------- tx ----------
  send(ixs: TransactionInstruction[], signers: Keypair[], cu = 1_400_000): TxResult {
    trace(`send ${ixs.length} ixs`);
    const tx = new Transaction();
    tx.recentBlockhash = this.svm.latestBlockhash();
    tx.feePayer = signers[0].publicKey;
    tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: cu }), ...ixs);
    tx.sign(...signers);
    const res = this.svm.sendTransaction(tx);
    this.svm.expireBlockhash();
    return res;
  }

  ok(ixs: TransactionInstruction[], signers: Keypair[]): TransactionMetadata {
    const res = this.send(ixs, signers);
    if (res instanceof FailedTransactionMetadata) {
      throw new Error(`tx failed: ${res.toString()}\n${res.meta().logs().join("\n")}`);
    }
    return res;
  }

  /** Expect failure; returns logs joined. Matches Anchor error names or raw substrings (`a|b` = either). */
  fail(ixs: TransactionInstruction[], signers: Keypair[], expected: string): string {
    const res = this.send(ixs, signers);
    if (!(res instanceof FailedTransactionMetadata)) throw new Error(`expected failure "${expected}", tx succeeded`);
    const logs = res.meta().logs().join("\n");
    const hit = expected.split("|").some((e) => logs.includes(e) || res.toString().includes(e));
    if (!hit) {
      throw new Error(`expected "${expected}", got: ${res.toString()}\n${logs}`);
    }
    return logs;
  }

  // ---------- tokens ----------
  createMint() {
    const rent = this.svm.minimumBalanceForRentExemption(BigInt(spl.MINT_SIZE));
    this.ok(
      [
        SystemProgram.createAccount({
          fromPubkey: this.admin.publicKey,
          newAccountPubkey: this.mint.publicKey,
          lamports: Number(rent),
          space: spl.MINT_SIZE,
          programId: spl.TOKEN_PROGRAM_ID,
        }),
        spl.createInitializeMint2Instruction(this.mint.publicKey, 6, this.admin.publicKey, null),
      ],
      [this.admin, this.mint],
    );
  }

  ata(owner: PublicKey, mint = this.mint.publicKey): PublicKey {
    return spl.getAssociatedTokenAddressSync(mint, owner, true);
  }

  createAta(owner: PublicKey, mint = this.mint.publicKey): PublicKey {
    const a = this.ata(owner, mint);
    this.ok(
      [spl.createAssociatedTokenAccountIdempotentInstruction(this.admin.publicKey, a, owner, mint)],
      [this.admin],
    );
    return a;
  }

  mintTo(owner: PublicKey, amount: bigint) {
    const a = this.createAta(owner);
    this.ok([spl.createMintToInstruction(this.mint.publicKey, a, this.admin.publicKey, amount)], [this.admin]);
  }

  balance(tokenAccount: PublicKey): bigint {
    const acc = this.svm.getAccount(tokenAccount);
    if (!acc) return 0n;
    return spl.AccountLayout.decode(Buffer.from(acc.data)).amount as bigint;
  }

  user(usdc = 10_000n * USDC): Keypair {
    const kp = Keypair.generate();
    this.svm.airdrop(kp.publicKey, 10_000_000_000n);
    this.mintTo(kp.publicKey, usdc);
    return kp;
  }

  // ---------- pyth ----------
  /** Write a PriceUpdateV2 account directly (owner = Pyth receiver). */
  setPriceUpdate(p: {
    feedId?: string;
    price: bigint;
    conf?: bigint;
    expo?: number;
    publishTime: number;
    full?: boolean;
    owner?: PublicKey;
    address?: PublicKey;
  }): PublicKey {
    const addr = p.address ?? Keypair.generate().publicKey;
    const buf = Buffer.alloc(134);
    let o = 0;
    Buffer.from(PRICE_UPDATE_V2_DISCRIMINATOR).copy(buf, o);
    o += 8;
    o += 32; // write authority
    if (p.full === false) {
      buf[o++] = 0;
      buf[o++] = 3;
    } else {
      buf[o++] = 1;
    }
    Buffer.from(hexToBytes(p.feedId ?? SOL_FEED)).copy(buf, o);
    o += 32;
    buf.writeBigInt64LE(p.price, o);
    o += 8;
    buf.writeBigUInt64LE(p.conf ?? (p.price < 0n ? -p.price : p.price) / 5000n, o); // 0.02%
    o += 8;
    buf.writeInt32LE(p.expo ?? -8, o);
    o += 4;
    buf.writeBigInt64LE(BigInt(p.publishTime), o);
    o += 8;
    buf.writeBigInt64LE(BigInt(p.publishTime - 1), o);
    this.svm.setAccount(addr, {
      lamports: 10_000_000,
      data: buf,
      owner: p.owner ?? PYTH_RECEIVER_COMPAT,
      executable: false,
      rentEpoch: 0,
    });
    return addr;
  }

  // ---------- strike ----------
  async initConfig(over: Partial<Parameters<StrikeIx["initConfig"]>[1]> = {}) {
    const params = {
      keeper: this.keeper.publicKey,
      collateralMint: this.mint.publicKey,
      allowedFeeds: [SOL_FEED],
      bucketSecs: 120,
      bucketCount: 5,
      minFilled: 4,
      maxConfBps: 50,
      settleGraceSecs: 60,
      fallbackDelaySecs: 3600,
      ...over,
    };
    this.ok([await this.ix.initConfig(this.admin.publicKey, params)], [this.admin]);
    return params;
  }

  fundAuthority(lamports = 100_000_000) {
    return SystemProgram.transfer({
      fromPubkey: this.keeper.publicKey,
      toPubkey: this.ix.authority,
      lamports,
    });
  }

  marketArgs(over: Partial<Parameters<StrikeIx["createStrikeMarket"]>[2]> = {}) {
    return {
      marketId: BigInt(Math.floor(Math.random() * 2 ** 48)),
      feedId: SOL_FEED,
      strikeRaw: 7_000_000_000n, // $70.00 at expo -8
      strikeExpo: -8,
      direction: 0,
      tradingEndTs: this.now() + 600,
      initialPriceBps: 500,
      name: "STRIKE SOL<70.00 test",
      ...over,
    };
  }

  async createMarket(over: Partial<Parameters<StrikeIx["createStrikeMarket"]>[2]> = {}, signer = this.keeper) {
    const args = this.marketArgs(over);
    const ix = await this.ix.createStrikeMarket(signer.publicKey, this.mint.publicKey, args);
    const res = this.ok([this.fundAuthority(), ix], [signer]);
    const pmMarket = this.ix.pmMarket(args.marketId);
    return { args, pmMarket, strikeMarket: this.ix.strikeMarket(pmMarket), res };
  }

  strikeMarket(addr: PublicKey) {
    const acc = this.svm.getAccount(addr);
    if (!acc) throw new Error("strike market missing");
    return this.strikeProgram.coder.accounts.decode("strikeMarket", Buffer.from(acc.data));
  }

  pmMarketState(addr: PublicKey) {
    const acc = this.svm.getAccount(addr);
    if (!acc) throw new Error("pm market missing");
    return this.pm.program.coder.accounts.decode("market", Buffer.from(acc.data));
  }

  async observe(strikeMarket: PublicKey, bucket: number, priceUpdate: PublicKey) {
    return this.send([await this.ix.recordObservation(strikeMarket, priceUpdate, bucket)], [this.keeper]);
  }

  /** Fill buckets [0..n) with the given prices (publish_time = bucket start + 5s). */
  async fillBuckets(strikeMarket: PublicKey, obsStart: number, prices: bigint[], bucketSecs = 120) {
    for (let b = 0; b < prices.length; b++) {
      const pu = this.setPriceUpdate({ price: prices[b], publishTime: obsStart + b * bucketSecs + 5 });
      const res = await this.observe(strikeMarket, b, pu);
      if (res instanceof FailedTransactionMetadata) {
        throw new Error(`observe ${b} failed: ${res.meta().logs().join("\n")}`);
      }
    }
  }

  // ---------- pm-AMM ----------
  async deposit(signer: Keypair, market: PublicKey, amount: bigint) {
    this.ok([await this.pm.ix.depositLiquidity({ signer: signer.publicKey, market, amount: new BN(amount.toString()) })], [signer]);
  }

  async ensureOutcomeAtas(owner: Keypair, market: PublicKey) {
    const yes = this.pm.yesMint(market);
    const no = this.pm.noMint(market);
    this.ok(
      [
        spl.createAssociatedTokenAccountIdempotentInstruction(owner.publicKey, this.ata(owner.publicKey, yes), owner.publicKey, yes),
        spl.createAssociatedTokenAccountIdempotentInstruction(owner.publicKey, this.ata(owner.publicKey, no), owner.publicKey, no),
      ],
      [owner],
    );
    return { yes: this.ata(owner.publicKey, yes), no: this.ata(owner.publicKey, no) };
  }

  async swap(signer: Keypair, market: PublicKey, direction: string, amountIn: bigint) {
    await this.ensureOutcomeAtas(signer, market);
    const ix = await this.pm.ix.swap({
      signer: signer.publicKey,
      market,
      direction,
      amountIn: new BN(amountIn.toString()),
      minOutput: new BN(0),
      creatorAuthority: this.ix.authority,
    });
    return this.ok([ix], [signer]);
  }

  async claim(signer: Keypair, market: PublicKey) {
    return this.ok([await this.pm.ix.claimWinnings({ signer: signer.publicKey, market })], [signer]);
  }
}
