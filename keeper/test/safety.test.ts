import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Keypair, TransactionInstruction } from "@solana/web3.js";
import { GENESIS_HASH_FOR } from "@strike/sdk";
import { Chain, SubmissionReceipt, TransactionSubmissionError } from "../src/chain";
import { e2e } from "../src/e2e";
import { seedIfEmpty } from "../src/jobs";
import { creditSeed } from "../src/ledger";

const receipt: SubmissionReceipt = { signature: "seed-signature", blockhash: "seed-blockhash", lastValidBlockHeight: 123 };
const pendingSeed = { receipt, day: "2026-12-03", amountUsdc: 25 };
const tempDirs: string[] = [];
function ledgerPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "strike-seed-"));
  tempDirs.push(dir);
  return path.join(dir, "pending.json");
}
afterEach(() => {
  while (tempDirs.length) fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

describe("mainnet write safety", () => {
  it("rejects an RPC whose genesis hash does not match the configured cluster", async () => {
    const chain = {
      env: { cluster: "devnet" },
      conn: { getGenesisHash: async () => GENESIS_HASH_FOR["mainnet-beta"] },
      assertCluster: Chain.prototype.assertCluster,
    } as unknown as Chain;
    await expect(chain.assertCluster()).rejects.toThrow(/RPC cluster mismatch/);
  });

  it("rejects a fallback RPC on another cluster", async () => {
    const chain = {
      env: { cluster: "devnet" },
      conn: { getGenesisHash: async () => GENESIS_HASH_FOR.devnet },
      fallback: { getGenesisHash: async () => GENESIS_HASH_FOR["mainnet-beta"] },
      assertCluster: Chain.prototype.assertCluster,
    } as unknown as Chain;
    await expect(chain.assertCluster()).rejects.toThrow(/RPC_FALLBACK_URL/);
  });

  it("refuses mainnet E2E before reading time or sending instructions", async () => {
    const now = vi.fn();
    const chain = { env: { cluster: "mainnet-beta" }, now } as unknown as Chain;
    await expect(e2e(chain)).rejects.toThrow(/devnet-only/);
    expect(now).not.toHaveBeenCalled();
  });

  it("derives and persists a submission receipt before sendRawTransaction", async () => {
    const keeper = Keypair.generate();
    const blockhash = Keypair.generate().publicKey.toBase58();
    const events: string[] = [];
    const conn = {
      getLatestBlockhash: async () => ({ blockhash, lastValidBlockHeight: 456 }),
      sendRawTransaction: async () => {
        events.push("send");
        throw new Error("response lost");
      },
    };
    const chain = Object.assign(Object.create(Chain.prototype), {
      env: { dryRun: false, keeper },
      conn,
      fallback: conn,
    }) as Chain;
    let submitted: SubmissionReceipt | undefined;
    try {
      await chain.send("test", [new TransactionInstruction({ keys: [], programId: keeper.publicKey })], 400_000, [], {
        retry: false,
        onSubmitted: (s) => {
          submitted = s;
          events.push("receipt");
        },
      });
      expect.unreachable("send should reject");
    } catch (e) {
      expect(e).toBeInstanceOf(TransactionSubmissionError);
      expect(submitted?.signature).toBe((e as TransactionSubmissionError).submission.signature);
      expect(submitted?.lastValidBlockHeight).toBe(456);
      expect(submitted?.signature.length).toBeGreaterThan(80);
      expect(events).toEqual(["receipt", "send"]);
    }
  });

  it("does not deposit twice when first deposit lands but confirmation is lost", async () => {
    const pendingSeedPath = ledgerPath();
    let lZero = "0";
    const send = vi.fn(async (...args: unknown[]) => {
      const opts = args[4] as { onSubmitted: (s: SubmissionReceipt) => void };
      opts.onSubmitted(receipt);
      lZero = "1";
      throw new TransactionSubmissionError(receipt, new Error("confirmation timeout"));
    });
    const chain = {
      env: {
        dryRun: false,
        seedUsdc: 25,
        dailySeedCapUsdc: 1000,
        collateralSymbol: "USDC",
        pendingSeedPath,
        spendLedgerPath: ledgerPath(),
      },
      pm: {
        fetchMarket: async () => ({ lZero: { toString: () => lZero } }),
        ix: { depositLiquidity: async () => ({}) },
      },
      send,
      recoverSubmission: async () => ({ state: "confirmed" }),
    } as unknown as Chain;
    const market = Keypair.generate().publicKey;

    await seedIfEmpty(chain, market, "lost-confirmation");
    await seedIfEmpty(chain, market, "lost-confirmation");
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][4]).toMatchObject({ retry: false });
    expect(JSON.parse(fs.readFileSync(pendingSeedPath, "utf8"))).toEqual({});
  });

  it("restores the daily seed cap from the durable ledger", async () => {
    const spendLedgerPath = ledgerPath();
    const day = new Date().toISOString().slice(0, 10);
    creditSeed(spendLedgerPath, "earlier-market", day, 990);
    const send = vi.fn();
    const fetchMarket = vi.fn();
    const chain = {
      env: {
        dryRun: false,
        seedUsdc: 25,
        dailySeedCapUsdc: 1000,
        collateralSymbol: "USDC",
        pendingSeedPath: ledgerPath(),
        spendLedgerPath,
      },
      pm: { fetchMarket },
      send,
    } as unknown as Chain;

    await seedIfEmpty(chain, Keypair.generate().publicKey, "over-cap");
    expect(send).not.toHaveBeenCalled();
    expect(fetchMarket).not.toHaveBeenCalled();
  });

  it("blocks later runs until a persisted receipt reaches a terminal state", async () => {
    const pendingSeedPath = ledgerPath();
    const market = Keypair.generate().publicKey;
    fs.writeFileSync(pendingSeedPath, JSON.stringify({ [market.toBase58()]: pendingSeed }));
    const recoverSubmission = vi
      .fn()
      .mockResolvedValueOnce({ state: "pending" })
      .mockResolvedValueOnce({ state: "confirmed" });
    const send = vi.fn();
    const fetchMarket = vi.fn();
    const chain = {
      env: {
        dryRun: false,
        seedUsdc: 25,
        dailySeedCapUsdc: 1000,
        collateralSymbol: "USDC",
        pendingSeedPath,
        spendLedgerPath: ledgerPath(),
      },
      pm: { fetchMarket },
      recoverSubmission,
      send,
    } as unknown as Chain;

    await seedIfEmpty(chain, market, "restart-pending");
    expect(JSON.parse(fs.readFileSync(pendingSeedPath, "utf8"))[market.toBase58()]).toEqual(pendingSeed);
    await seedIfEmpty(chain, market, "restart-pending");
    expect(send).not.toHaveBeenCalled();
    expect(fetchMarket).not.toHaveBeenCalled();
    expect(recoverSubmission).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fs.readFileSync(pendingSeedPath, "utf8"))).toEqual({});
  });
});
