import { PublicKey, SystemProgram, SYSVAR_RENT_PUBKEY, TransactionInstruction } from "@solana/web3.js";
import {
  PM_AMM_PROGRAM_ID,
  PYTH_RECEIVER_COMPAT,
  PYTH_RECEIVER_CORE,
  TOKEN_METADATA_PROGRAM_ID,
} from "./constants";
import {
  authorityPda,
  configPda,
  hexToBytes,
  metadataPda,
  noMintPda,
  pmMarketPda,
  strikeMarketPda,
  vaultPda,
  yesMintPda,
} from "./pda";

export const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");

/** Minimal shape of an Anchor `Program` (works with @anchor-lang/core and @coral-xyz/anchor). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnchorProgramLike = { programId: PublicKey; methods: any; account: any; coder: any };

export interface ConfigParams {
  keeper: PublicKey;
  pmAmmProgram?: PublicKey;
  collateralMint: PublicKey;
  allowedFeeds: string[]; // hex feed ids
  bucketSecs: number;
  bucketCount: number;
  minFilled: number;
  maxConfBps: number;
  settleGraceSecs: number;
  fallbackDelaySecs: number;
}

export const DEFAULT_WINDOW = { bucketSecs: 120, bucketCount: 15, minFilled: 12 } as const;
export const FAST_WINDOW = { bucketSecs: 120, bucketCount: 5, minFilled: 4 } as const;

// Anchor's BN is CJS; accept anything with a toString and let the coder handle it.
type BNCtor = new (v: string | number) => unknown;

function configArg(p: ConfigParams) {
  return {
    keeper: p.keeper,
    pmAmmProgram: p.pmAmmProgram ?? PM_AMM_PROGRAM_ID,
    collateralMint: p.collateralMint,
    allowedFeeds: p.allowedFeeds.map((f) => Array.from(hexToBytes(f))),
    bucketSecs: p.bucketSecs,
    bucketCount: p.bucketCount,
    minFilled: p.minFilled,
    maxConfBps: p.maxConfBps,
    settleGraceSecs: p.settleGraceSecs,
    fallbackDelaySecs: p.fallbackDelaySecs,
  };
}

export class StrikeIx {
  readonly config: PublicKey;
  readonly authority: PublicKey;

  constructor(
    readonly program: AnchorProgramLike,
    readonly BN: BNCtor,
    readonly pmAmm: PublicKey = PM_AMM_PROGRAM_ID,
  ) {
    this.config = configPda(program.programId);
    this.authority = authorityPda(program.programId);
  }

  strikeMarket(pmMarket: PublicKey) {
    return strikeMarketPda(pmMarket, this.program.programId);
  }

  pmMarket(marketId: bigint) {
    return pmMarketPda(marketId, this.pmAmm);
  }

  /**
   * `payer` funds the config account. `admin` is installed atomically as the final
   * config admin, so a hot deployment payer never needs to become admin.
   */
  initConfig(payer: PublicKey, p: ConfigParams, admin: PublicKey = payer): Promise<TransactionInstruction> {
    return this.program.methods
      .initConfig(configArg(p), admin)
      .accountsStrict({ payer, config: this.config, systemProgram: SystemProgram.programId })
      .instruction();
  }

  updateConfig(admin: PublicKey, p: ConfigParams): Promise<TransactionInstruction> {
    return this.program.methods
      .updateConfig(configArg(p))
      .accountsStrict({ admin, config: this.config })
      .instruction();
  }

  setPaused(admin: PublicKey, paused: boolean): Promise<TransactionInstruction> {
    return this.program.methods.setPaused(paused).accountsStrict({ admin, config: this.config }).instruction();
  }

  setAdmin(admin: PublicKey, newAdmin: PublicKey): Promise<TransactionInstruction> {
    return this.program.methods.setAdmin(newAdmin).accountsStrict({ admin, config: this.config }).instruction();
  }

  createStrikeMarket(
    keeper: PublicKey,
    collateralMint: PublicKey,
    a: {
      marketId: bigint;
      feedId: string;
      strikeRaw: bigint;
      strikeExpo: number;
      direction: number;
      tradingEndTs: number;
      initialPriceBps: number;
      name: string;
    },
  ): Promise<TransactionInstruction> {
    const pmMarket = this.pmMarket(a.marketId);
    const yesMint = yesMintPda(pmMarket, this.pmAmm);
    const noMint = noMintPda(pmMarket, this.pmAmm);
    return this.program.methods
      .createStrikeMarket({
        marketId: new this.BN(a.marketId.toString()),
        feedId: Array.from(hexToBytes(a.feedId)),
        strikePrice: new this.BN(a.strikeRaw.toString()),
        strikeExpo: a.strikeExpo,
        direction: a.direction,
        tradingEndTs: new this.BN(a.tradingEndTs),
        initialPriceBps: a.initialPriceBps,
        name: a.name,
      })
      .accountsStrict({
        keeper,
        config: this.config,
        authority: this.authority,
        strikeMarket: this.strikeMarket(pmMarket),
        pmMarket,
        collateralMint,
        yesMint,
        noMint,
        vault: vaultPda(pmMarket, this.pmAmm),
        yesMetadata: metadataPda(yesMint),
        noMetadata: metadataPda(noMint),
        tokenMetadataProgram: TOKEN_METADATA_PROGRAM_ID,
        tokenProgram: TOKEN_PROGRAM_ID,
        rent: SYSVAR_RENT_PUBKEY,
        pmAmmProgram: this.pmAmm,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
  }

  recordObservation(strikeMarket: PublicKey, priceUpdate: PublicKey, bucket: number): Promise<TransactionInstruction> {
    return this.program.methods
      .recordObservation(bucket)
      .accountsStrict({ strikeMarket, priceUpdate })
      .instruction();
  }

  settle(pmMarket: PublicKey): Promise<TransactionInstruction> {
    return this.program.methods
      .settle()
      .accountsStrict({
        config: this.config,
        strikeMarket: this.strikeMarket(pmMarket),
        authority: this.authority,
        pmMarket,
        pmAmmProgram: this.pmAmm,
      })
      .instruction();
  }

  fallbackSettle(admin: PublicKey, pmMarket: PublicKey, side: 1 | 2): Promise<TransactionInstruction> {
    return this.program.methods
      .fallbackSettle(side)
      .accountsStrict({
        admin,
        config: this.config,
        strikeMarket: this.strikeMarket(pmMarket),
        authority: this.authority,
        pmMarket,
        pmAmmProgram: this.pmAmm,
      })
      .instruction();
  }

  sweepFees(admin: PublicKey, feeAccount: PublicKey, destination: PublicKey, amount: bigint): Promise<TransactionInstruction> {
    return this.program.methods
      .sweepFees(new this.BN(amount.toString()))
      .accountsStrict({
        admin,
        config: this.config,
        authority: this.authority,
        feeAccount,
        destination,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .instruction();
  }
}

export const PYTH_RECEIVERS = [PYTH_RECEIVER_CORE, PYTH_RECEIVER_COMPAT];
