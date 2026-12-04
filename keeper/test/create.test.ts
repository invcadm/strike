import path from "node:path";
import os from "node:os";
import { describe, expect, it, vi } from "vitest";
import { Keypair } from "@solana/web3.js";
import { ASSETS } from "@strike/sdk";
import type { Chain } from "../src/chain";
import { createSeries } from "../src/jobs";

const HOUR = 3600;
const tmp = (name: string) => path.join(os.tmpdir(), `strike-create-${process.pid}-${name}.json`);

/** 09:00 UTC: the next daily expiry is today at 20:00. */
const NOW = Math.floor(Date.UTC(2026, 11, 4, 9, 0, 0) / 1000);
const END_TS = Math.floor(Date.UTC(2026, 11, 4, 20, 0, 0) / 1000);

function makeChain(markets: unknown[] = []) {
  const pmMarket = Keypair.generate().publicKey;
  const chain = {
    env: {
      series: "daily",
      dailyHourUtc: 20,
      fastDurationSecs: 600,
      assets: ["SOL"],
      maxStrikes: 2,
      authorityTopUpLamports: 60_000_000,
      collateralMint: Keypair.generate().publicKey,
      collateralSymbol: "mUSDC",
      seedUsdc: 25,
      dailySeedCapUsdc: 50,
      dryRun: false,
      pendingSeedPath: tmp("pending"),
      spendLedgerPath: tmp("spend"),
    },
    now: vi.fn(async () => NOW),
    strikeMarkets: vi.fn(async () => markets),
    spot: vi.fn(async () => ({ price: 100, publishTime: NOW })),
    conn: { getBalance: vi.fn(async () => 10 * 1e9) },
    ix: {
      pmMarket: vi.fn(() => pmMarket),
      strikeMarket: vi.fn(() => Keypair.generate().publicKey),
      authority: Keypair.generate().publicKey,
      createStrikeMarket: vi.fn(async (..._args: unknown[]) => ({})),
    },
    exists: vi.fn(async () => false),
    createAtaIx: vi.fn(() => ({})),
    send: vi.fn(async () => undefined),
    keeperKey: Keypair.generate().publicKey,
    pm: { fetchMarket: vi.fn(async () => ({ lZero: 1_000_000n })) },
  };
  return chain as unknown as Chain & typeof chain;
}

describe("createSeries", () => {
  it("creates a series when none exists for the planned expiry", async () => {
    const chain = makeChain([]);
    await createSeries(chain);

    expect(chain.spot).toHaveBeenCalledWith("SOL");
    expect(chain.ix.createStrikeMarket).toHaveBeenCalled();
    // Every created market gets an authority top-up plus a create instruction.
    expect(chain.send).toHaveBeenCalled();
  });

  it("never mints a second series for an expiry that already has markets", async () => {
    const chain = makeChain([
      {
        feedId: ASSETS.SOL.feedId,
        tradingEndTs: END_TS,
        pmMarket: Keypair.generate().publicKey,
      },
    ]);
    await createSeries(chain);

    expect(chain.strikeMarkets).toHaveBeenCalled();
    expect(chain.spot).not.toHaveBeenCalled();
    expect(chain.ix.createStrikeMarket).not.toHaveBeenCalled();
    expect(chain.send).not.toHaveBeenCalled();
  });

  it("does not create anything when the market list cannot be read", async () => {
    const chain = makeChain([]);
    chain.strikeMarkets = vi.fn(async () => {
      throw new Error("rpc down");
    });
    await createSeries(chain);

    expect(chain.spot).not.toHaveBeenCalled();
    expect(chain.ix.createStrikeMarket).not.toHaveBeenCalled();
  });

  it("targets the next daily expiry, not a past one", async () => {
    const chain = makeChain([]);
    await createSeries(chain);

    const created = chain.ix.createStrikeMarket.mock.calls[0]?.[2] as unknown as { tradingEndTs: number };
    expect(created.tradingEndTs).toBe(END_TS);
  });
});
