import { beforeEach, describe, expect, it } from "vitest";
import { Keypair, PublicKey } from "@solana/web3.js";
import { FailedTransactionMetadata } from "litesvm";
import { PYTH_RECEIVER_CORE, TOKEN_METADATA_PROGRAM_ID, windowEnd } from "@strike/sdk";
import { ETH_FEED, Harness, SOL_FEED, USDC } from "./harness";

const P = (usd: number) => BigInt(Math.round(usd * 1e8));
const STRIKE = P(70);

describe("strike program (LiteSVM, pm-AMM + Metaplex from devnet)", () => {
  let h: Harness;

  beforeEach(async () => {
    h = new Harness();
    await h.initConfig();
  });

  describe("create_strike_market", () => {
    it("creates pm-AMM market with the Strike PDA as authority (case 1)", async () => {
      const { args, pmMarket, strikeMarket, res } = await h.createMarket();
      console.log(`create_strike_market CU: ${res.computeUnitsConsumed()}`);
      const sm = h.strikeMarket(strikeMarket);
      expect(sm.pmMarket.equals(pmMarket)).toBe(true);
      const raw = Buffer.from(h.svm.getAccount(strikeMarket)!.data);
      expect(raw.readBigUInt64LE(8 + 32)).toBe(args.marketId);
      // (BN#toString misbehaves for >2^32 values inside vitest workers; raw bytes are the source of truth.)
      expect(sm.strikePrice.toString()).toBe(STRIKE.toString());
      expect(sm.strikeExpo).toBe(-8);
      expect(sm.direction).toBe(0);
      expect(sm.tradingEndTs.toNumber()).toBe(args.tradingEndTs);
      expect(sm.obsStartTs.toNumber()).toBe(args.tradingEndTs);
      expect(sm.bucketSecs).toBe(120);
      expect(sm.bucketCount).toBe(5);
      expect(sm.minFilled).toBe(4);
      expect(sm.status).toBe(0);
      const m = h.pmMarketState(pmMarket);
      expect(m.authority.equals(h.ix.authority)).toBe(true);
      expect(m.endTs.toNumber()).toBe(args.tradingEndTs);
      expect(m.initialPriceBps).toBe(500);
      expect(m.collateralMint.equals(h.mint.publicKey)).toBe(true);
    });

    it("rejects bad inputs (case 2)", async () => {
      const kp = h.keeper.publicKey;
      const mint = h.mint.publicKey;
      const tryCreate = async (over: object, expected: string, signer = h.keeper) => {
        const ix = await h.ix.createStrikeMarket(signer.publicKey, mint, h.marketArgs(over));
        h.fail([h.fundAuthority(), ix], [signer, ...(signer === h.keeper ? [] : [h.keeper])], expected);
      };
      const stranger = Keypair.generate();
      h.svm.airdrop(stranger.publicKey, 10_000_000_000n);
      await tryCreate({}, "Unauthorized", stranger);
      await tryCreate({ feedId: ETH_FEED }, "FeedNotAllowed");
      await tryCreate({ initialPriceBps: 99 }, "InvalidBps");
      await tryCreate({ initialPriceBps: 9901 }, "InvalidBps");
      await tryCreate({ tradingEndTs: h.now() + 300 }, "InvalidEndTs");
      await tryCreate({ name: "x".repeat(65) }, "NameTooLong");
      await tryCreate({ name: "" }, "NameTooLong");
      await tryCreate({ direction: 2 }, "InvalidDirection");
      await tryCreate({ strikeRaw: 0n }, "InvalidStrike");
      h.ok([await h.ix.setPaused(h.admin.publicKey, true)], [h.admin]);
      await tryCreate({}, "Paused");
      expect(kp).toBeDefined();
    });

    it("rejects a pm_market that does not match market_id", async () => {
      const args = h.marketArgs();
      const ix = await h.ix.createStrikeMarket(h.keeper.publicKey, h.mint.publicKey, args);
      const other = h.ix.pmMarket(args.marketId + 1n);
      // swap the pm_market key and the strike_market PDA derived from it
      ix.keys[4].pubkey = other;
      ix.keys[3].pubkey = h.ix.strikeMarket(other);
      h.fail([h.fundAuthority(), ix], [h.keeper], "InvalidPmMarket");
    });

    it("is idempotent per market id (second create fails, no duplicate)", async () => {
      const { args } = await h.createMarket();
      const ix = await h.ix.createStrikeMarket(h.keeper.publicKey, h.mint.publicKey, args);
      // Anchor 1.2 `init` on an address with lamports uses System CreateAccountAllowPrefund;
      // an existing account fails either as "already in use" or as an invalid system ix.
      h.fail([h.fundAuthority(), ix], [h.keeper], "already in use|invalid instruction data");
      expect(h.strikeMarket(h.ix.strikeMarket(h.ix.pmMarket(args.marketId))).status).toBe(0);
    });
  });

  describe("record_observation", () => {
    it("fills a bucket (case 3) and replaces only with an earlier update (case 5)", async () => {
      const { args, strikeMarket } = await h.createMarket();
      const s = args.tradingEndTs;
      const later = h.setPriceUpdate({ price: P(71), publishTime: s + 60 });
      expect((await h.observe(strikeMarket, 0, later)) instanceof FailedTransactionMetadata).toBe(false);
      let sm = h.strikeMarket(strikeMarket);
      expect(sm.filledMask.toString()).toBe("1");
      expect(sm.prices[0].toString()).toBe(P(71).toString());

      const same = h.setPriceUpdate({ price: P(60), publishTime: s + 60 });
      h.fail([await h.ix.recordObservation(strikeMarket, same, 0)], [h.keeper], "NotEarlierThanStored");
      const evenLater = h.setPriceUpdate({ price: P(60), publishTime: s + 100 });
      h.fail([await h.ix.recordObservation(strikeMarket, evenLater, 0)], [h.keeper], "NotEarlierThanStored");

      const earlier = h.setPriceUpdate({ price: P(72), publishTime: s + 1 });
      h.ok([await h.ix.recordObservation(strikeMarket, earlier, 0)], [h.keeper]);
      sm = h.strikeMarket(strikeMarket);
      expect(sm.prices[0].toString()).toBe(P(72).toString());
      expect(sm.publishTimes[0].toNumber()).toBe(s + 1);
    });

    it("accepts the Pyth Core receiver too and normalizes exponents", async () => {
      const { args, strikeMarket } = await h.createMarket();
      const pu = h.setPriceUpdate({ price: 7_100_000n, expo: -5, publishTime: args.tradingEndTs + 130, owner: PYTH_RECEIVER_CORE });
      h.ok([await h.ix.recordObservation(strikeMarket, pu, 1)], [h.keeper]);
      expect(h.strikeMarket(strikeMarket).prices[1].toString()).toBe(P(71).toString());
    });

    it("rejects bad updates (case 4)", async () => {
      const { args, strikeMarket } = await h.createMarket();
      const s = args.tradingEndTs;
      const obs = async (b: number, pu: PublicKey, expected: string) =>
        h.fail([await h.ix.recordObservation(strikeMarket, pu, b)], [h.keeper], expected);

      await obs(0, h.setPriceUpdate({ feedId: ETH_FEED, price: P(70), publishTime: s + 1 }), "WrongFeed");
      await obs(0, h.setPriceUpdate({ price: P(70), publishTime: s + 1, full: false }), "NotFullyVerified");
      await obs(0, h.setPriceUpdate({ price: P(70), publishTime: s - 1 }), "PublishTimeOutsideBucket");
      await obs(0, h.setPriceUpdate({ price: P(70), publishTime: s + 120 }), "PublishTimeOutsideBucket");
      await obs(5, h.setPriceUpdate({ price: P(70), publishTime: s + 600 }), "BucketOutOfRange");
      await obs(0, h.setPriceUpdate({ price: P(70), conf: P(70) / 100n, publishTime: s + 1 }), "ConfidenceTooWide");
      await obs(0, h.setPriceUpdate({ price: -P(70), publishTime: s + 1 }), "ConfidenceTooWide");
      await obs(
        0,
        h.setPriceUpdate({ price: P(70), publishTime: s + 1, owner: Keypair.generate().publicKey }),
        "InvalidPriceAccount",
      );
    });
  });

  describe("settle", () => {
    async function readyMarket(prices: bigint[], over: object = {}) {
      const m = await h.createMarket(over);
      await h.fillBuckets(m.strikeMarket, m.args.tradingEndTs, prices);
      return m;
    }

    it("rejects before window end + grace, with too few buckets, and twice (case 6)", async () => {
      const m = await readyMarket([P(69), P(69), P(69)]);
      const end = windowEnd(m.args.tradingEndTs, 120, 5);
      h.warp(end + 59);
      h.fail([await h.ix.settle(m.pmMarket)], [h.keeper], "WindowNotClosed");
      h.warp(end + 60);
      h.fail([await h.ix.settle(m.pmMarket)], [h.keeper], "InsufficientObservations");

      const m2 = await (async () => {
        h.warp(h.now() - 10_000);
        return readyMarket([P(69), P(69), P(69), P(69)]);
      })();
      h.warp(windowEnd(m2.args.tradingEndTs, 120, 5) + 60);
      h.ok([await h.ix.settle(m2.pmMarket)], [h.keeper]);
      h.fail([await h.ix.settle(m2.pmMarket)], [h.keeper], "AlreadySettled");
    });

    const cases: [string, number, bigint[], number][] = [
      ["Below YES", 0, [P(69), P(69.5), P(71), P(69.9)], 1],
      ["Below NO", 0, [P(71), P(70.5), P(69), P(72)], 2],
      ["Below tie -> NO", 0, [P(70), P(70), P(69), P(71)], 2],
      ["Above YES", 1, [P(71), P(70.5), P(69), P(72)], 1],
      ["Above tie -> NO", 1, [P(70), P(70), P(71), P(69)], 2],
    ];
    for (const [label, direction, prices, side] of cases) {
      it(`${label} (case 7) resolves pm-AMM to match (case 8)`, async () => {
        const m = await readyMarket(prices, { direction });
        h.warp(windowEnd(m.args.tradingEndTs, 120, 5) + 60);
        const res = h.ok([await h.ix.settle(m.pmMarket)], [h.keeper]);
        console.log(`settle CU: ${res.computeUnitsConsumed()}`);
        const sm = h.strikeMarket(m.strikeMarket);
        expect(sm.status).toBe(1);
        expect(sm.winningSide).toBe(side);
        const pm = h.pmMarketState(m.pmMarket);
        expect(pm.resolved).toBe(true);
        expect(pm.winningSide).toBe(side);
      });
    }

    it("full cycle: seed, trade, observe, settle, claim (case 8) and fees (case 11)", async () => {
      const m = await h.createMarket();
      const lp = h.keeper;
      h.mintTo(lp.publicKey, 20_000n * USDC);
      await h.deposit(lp, m.pmMarket, 20_000n * USDC);

      const feeAta = h.createAta(h.ix.authority);
      const alice = h.user();
      const bob = h.user();
      await h.swap(alice, m.pmMarket, "usdcToYes", 100n * USDC);
      expect(h.balance(feeAta)).toBe(1n * USDC); // 1% of the USDC leg to the creator
      await h.swap(bob, m.pmMarket, "usdcToNo", 100n * USDC);
      expect(h.balance(feeAta)).toBe(2n * USDC);

      const aliceYes = h.balance(h.ata(alice.publicKey, h.pm.yesMint(m.pmMarket)));
      expect(aliceYes > 100n * USDC).toBe(true);

      // trading closes at end_ts
      h.warp(m.args.tradingEndTs);
      await expect(h.swap(alice, m.pmMarket, "usdcToYes", USDC)).rejects.toThrow();

      await h.fillBuckets(m.strikeMarket, m.args.tradingEndTs, [P(69), P(69), P(69), P(69), P(69)]);
      h.warp(windowEnd(m.args.tradingEndTs, 120, 5) + 60);
      h.ok([await h.ix.settle(m.pmMarket)], [h.keeper]);

      const before = h.balance(h.ata(alice.publicKey));
      await h.claim(alice, m.pmMarket);
      expect(h.balance(h.ata(alice.publicKey)) - before).toBe(aliceYes);
      const bobBefore = h.balance(h.ata(bob.publicKey));
      await h.claim(bob, m.pmMarket).catch(() => undefined);
      expect(h.balance(h.ata(bob.publicKey))).toBe(bobBefore);

      // sweep: admin only
      const treasury = h.createAta(h.admin.publicKey);
      const stranger = h.user(0n);
      h.fail(
        [await h.ix.sweepFees(stranger.publicKey, feeAta, h.ata(stranger.publicKey), 2n * USDC)],
        [stranger],
        "Unauthorized",
      );
      const t0 = h.balance(treasury);
      h.ok([await h.ix.sweepFees(h.admin.publicKey, feeAta, treasury, 2n * USDC)], [h.admin]);
      expect(h.balance(treasury) - t0).toBe(2n * USDC);
      expect(h.balance(feeAta)).toBe(0n);
    });
  });

  describe("fallback_settle (case 9)", () => {
    it("only after the delay and only when observations are insufficient", async () => {
      const m = await h.createMarket();
      const end = windowEnd(m.args.tradingEndTs, 120, 5);
      h.warp(end + 3599);
      h.fail([await h.ix.fallbackSettle(h.admin.publicKey, m.pmMarket, 2)], [h.admin], "FallbackNotAvailable");
      h.warp(end + 3600);
      h.fail([await h.ix.fallbackSettle(h.keeper.publicKey, m.pmMarket, 2)], [h.keeper], "Unauthorized");
      h.fail([await h.ix.fallbackSettle(h.admin.publicKey, m.pmMarket, 3 as 2)], [h.admin], "InvalidSide");
      h.ok([await h.ix.fallbackSettle(h.admin.publicKey, m.pmMarket, 2)], [h.admin]);
      const sm = h.strikeMarket(m.strikeMarket);
      expect(sm.status).toBe(2);
      expect(h.pmMarketState(m.pmMarket).winningSide).toBe(2);
    });

    it("is refused when enough buckets were filled", async () => {
      const m = await h.createMarket();
      await h.fillBuckets(m.strikeMarket, m.args.tradingEndTs, [P(69), P(69), P(69), P(69)]);
      h.warp(windowEnd(m.args.tradingEndTs, 120, 5) + 3600);
      h.fail([await h.ix.fallbackSettle(h.admin.publicKey, m.pmMarket, 2)], [h.admin], "FallbackNotAvailable");
    });
  });

  describe("config and adversarial", () => {
    it("app decoder (app/src/lib/strike.ts) matches real on-chain StrikeMarket bytes", async () => {
      const { decodeStrikeMarket } = await import("../app/src/lib/strike");
      const m = await h.createMarket({ direction: 1 });
      await h.fillBuckets(m.strikeMarket, m.args.tradingEndTs, [P(71), P(72), P(69), P(73)]);
      h.warp(windowEnd(m.args.tradingEndTs, 120, 5) + 60);
      h.ok([await h.ix.settle(m.pmMarket)], [h.keeper]);
      const data = h.svm.getAccount(m.strikeMarket)!.data;
      expect(data.length).toBe(8 + 1113);
      const d = decodeStrikeMarket(data);
      expect(d.pmMarket.equals(m.pmMarket)).toBe(true);
      expect(d.marketId).toBe(m.args.marketId);
      expect(d.strikePrice).toBe(STRIKE);
      expect(d.strikeExpo).toBe(-8);
      expect(d.direction).toBe(1);
      expect(d.tradingEndTs).toBe(m.args.tradingEndTs);
      expect([d.bucketSecs, d.bucketCount, d.minFilled, d.maxConfBps]).toEqual([120, 5, 4, 50]);
      expect(d.prices.slice(0, 5)).toEqual([P(71), P(72), P(69), P(73), 0n]);
      expect(d.publishTimes[2]).toBe(m.args.tradingEndTs + 2 * 120 + 5);
      expect(d.filledMask).toBe(0b1111n);
      expect(d.status).toBe(1);
      expect(d.settlePrice).toBe(P(71));
      expect(d.winningSide).toBe(1);
      expect(d.settledAt).toBe(h.now());
    });

    it("config change does not alter a live market (case 10)", async () => {
      const m = await h.createMarket();
      h.ok(
        [
          await h.ix.updateConfig(h.admin.publicKey, {
            keeper: h.keeper.publicKey,
            collateralMint: h.mint.publicKey,
            allowedFeeds: [],
            bucketSecs: 60,
            bucketCount: 30,
            minFilled: 20,
            maxConfBps: 1,
            settleGraceSecs: 0,
            fallbackDelaySecs: 0,
          }),
        ],
        [h.admin],
      );
      const sm = h.strikeMarket(m.strikeMarket);
      expect([sm.bucketSecs, sm.bucketCount, sm.minFilled, sm.maxConfBps]).toEqual([120, 5, 4, 50]);
      // still observable/settleable with the original params
      await h.fillBuckets(m.strikeMarket, m.args.tradingEndTs, [P(69), P(69), P(69), P(69)]);
      h.warp(windowEnd(m.args.tradingEndTs, 120, 5) + 60);
      h.ok([await h.ix.settle(m.pmMarket)], [h.keeper]);
    });

    it("update_config is admin-only", async () => {
      h.fail(
        [
          await h.ix.updateConfig(h.keeper.publicKey, {
            keeper: h.keeper.publicKey,
            collateralMint: h.mint.publicKey,
            allowedFeeds: [],
            bucketSecs: 60,
            bucketCount: 30,
            minFilled: 20,
            maxConfBps: 1,
            settleGraceSecs: 0,
            fallbackDelaySecs: 0,
          }),
        ],
        [h.keeper],
        "Unauthorized",
      );
    });

    it("rejects observations on a settled market and a wrong pm-AMM program (case 12)", async () => {
      const m = await h.createMarket();
      await h.fillBuckets(m.strikeMarket, m.args.tradingEndTs, [P(69), P(69), P(69), P(69)]);
      h.warp(windowEnd(m.args.tradingEndTs, 120, 5) + 60);

      const bad = await h.ix.settle(m.pmMarket);
      bad.keys[4].pubkey = TOKEN_METADATA_PROGRAM_ID; // executable, but not pm-AMM
      h.fail([bad], [h.keeper], "ConstraintAddress");

      h.ok([await h.ix.settle(m.pmMarket)], [h.keeper]);
      const pu = h.setPriceUpdate({ price: P(1), publishTime: m.args.tradingEndTs + 481 });
      h.fail([await h.ix.recordObservation(m.strikeMarket, pu, 4)], [h.keeper], "AlreadySettled");
    });

    it("init_config installs a different cold admin atomically", async () => {
      const fresh = new Harness();
      const payer = Keypair.generate();
      fresh.svm.airdrop(payer.publicKey, 10_000_000_000n);
      const coldAdmin = Keypair.generate().publicKey;
      const params = {
        keeper: fresh.keeper.publicKey,
        collateralMint: fresh.mint.publicKey,
        allowedFeeds: [SOL_FEED],
        bucketSecs: 120,
        bucketCount: 5,
        minFilled: 4,
        maxConfBps: 50,
        settleGraceSecs: 60,
        fallbackDelaySecs: 3600,
      };
      fresh.ok([await fresh.ix.initConfig(payer.publicKey, params, coldAdmin)], [payer]);
      const account = fresh.svm.getAccount(fresh.ix.config);
      expect(account).toBeTruthy();
      const config = fresh.strikeProgram.coder.accounts.decode("config", Buffer.from(account!.data));
      expect(config.admin.equals(coldAdmin)).toBe(true);
      expect(config.keeper.equals(fresh.keeper.publicKey)).toBe(true);
      // The temporary payer has no admin power.
      fresh.fail([await fresh.ix.setPaused(payer.publicKey, true)], [payer], "Unauthorized");
    });

    it("init_config rejects the default pubkey as admin", async () => {
      const fresh = new Harness();
      const payer = Keypair.generate();
      fresh.svm.airdrop(payer.publicKey, 10_000_000_000n);
      const params = {
        keeper: fresh.keeper.publicKey,
        collateralMint: fresh.mint.publicKey,
        allowedFeeds: [SOL_FEED],
        bucketSecs: 120,
        bucketCount: 5,
        minFilled: 4,
        maxConfBps: 50,
        settleGraceSecs: 60,
        fallbackDelaySecs: 3600,
      };
      fresh.fail(
        [await fresh.ix.initConfig(payer.publicKey, params, PublicKey.default)],
        [payer],
        "InvalidConfig",
      );
    });

    it("settle twice in one transaction fails atomically", async () => {
      const m = await h.createMarket();
      await h.fillBuckets(m.strikeMarket, m.args.tradingEndTs, [P(69), P(69), P(69), P(69)]);
      h.warp(windowEnd(m.args.tradingEndTs, 120, 5) + 60);
      const ix = await h.ix.settle(m.pmMarket);
      h.fail([ix, ix], [h.keeper], "AlreadySettled");
      expect(h.strikeMarket(m.strikeMarket).status).toBe(0);
    });
  });
});
