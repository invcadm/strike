import { LAMPORTS_PER_SOL, SystemProgram } from "@solana/web3.js";
import { ASSETS, STATUS_OPEN, filledCount } from "@strike/sdk";
import { BN, Chain, type StrikeMarketView, TransactionSubmissionError } from "./chain";
import { clearPendingSeed, creditSeed, readPendingSeeds, savePendingSeed, spentOnDay } from "./ledger";
import { log } from "./log";
import { inWindow, planObservations, planSettlements, FeedSample } from "./plan";
import { planLadder, plannedExpiry } from "./schedule";

const MAX_SPOT_AGE_SECS = 300;
const OBS_PER_TX = 6;
const utcDay = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

/** Create today's (or the next fast) series if missing, then seed liquidity. Idempotent. */
export async function createSeries(chain: Chain): Promise<void> {
  const env = chain.env;
  const now = await chain.now();
  const endTs = plannedExpiry(env.series, now, env.dailyHourUtc, env.fastDurationSecs);

  // One series per expiry, whatever the spot does. The ladder is derived from the
  // live price, so re-running creation every tick would mint a new market (and a
  // new 0.06 SOL authority top-up) each time price moved. If any market already
  // exists for this expiry we only fill in missing liquidity.
  let existing: StrikeMarketView[];
  try {
    existing = await chain.strikeMarkets();
  } catch (e) {
    log.warn(`createSeries: cannot list markets (${(e as Error).message}); skipping creation this run`);
    return;
  }

  for (const asset of env.assets) {
    const series = existing.filter((m) => m.feedId === ASSETS[asset].feedId && m.tradingEndTs === endTs);
    if (series.length) {
      for (const m of series) await seedIfEmpty(chain, m.pmMarket, `series-${asset}-${endTs}`);
      continue;
    }

    const spot = await chain.spot(asset);
    if (now - spot.publishTime > MAX_SPOT_AGE_SECS) {
      log.warn(`createSeries: ${asset} spot is ${now - spot.publishTime}s old, skipping`);
      continue;
    }
    const ladder = planLadder(env.series, asset, spot.price, now, endTs);
    if (ladder.length > env.maxStrikes) {
      log.info(`createSeries: ${asset} ${ladder.length} strikes planned, creating ${env.maxStrikes} (SOL budget)`);
      ladder.length = env.maxStrikes;
    }
    const need = 50_000_000 + ladder.length * (env.authorityTopUpLamports + 30_000_000);
    const sol = await chain.conn.getBalance(chain.keeperKey);
    if (sol < need) {
      log.warn(
        `createSeries: skipping ${asset}, need ~${(need / 1e9).toFixed(3)} SOL (rent+fees), have ${(sol / 1e9).toFixed(3)}`,
      );
      continue;
    }
    log.info(`createSeries: ${asset} spot=${spot.price.toFixed(4)} end=${new Date(endTs * 1000).toISOString()} strikes=${ladder.map((e) => e.strike).join(",") || "none"}`);
    for (const e of ladder) {
      const pmMarket = chain.ix.pmMarket(e.marketId);
      const sm = chain.ix.strikeMarket(pmMarket);
      if (!(await chain.exists(sm))) {
        const create = await chain.ix.createStrikeMarket(chain.keeperKey, env.collateralMint, {
          marketId: e.marketId,
          feedId: ASSETS[asset].feedId,
          strikeRaw: e.strikeRaw,
          strikeExpo: e.strikeExpo,
          direction: e.direction,
          tradingEndTs: e.tradingEndTs,
          initialPriceBps: e.initialPriceBps,
          name: e.name,
        });
        await chain.send(`create ${e.name} (p=${(e.fairP * 100).toFixed(1)}%)`, [
          SystemProgram.transfer({
            fromPubkey: chain.keeperKey,
            toPubkey: chain.ix.authority,
            lamports: env.authorityTopUpLamports,
          }),
          chain.createAtaIx(chain.ix.authority),
          create,
        ]);
      }
      await seedIfEmpty(chain, pmMarket, e.name);
    }
  }
}

export async function seedIfEmpty(chain: Chain, pmMarket: import("@solana/web3.js").PublicKey, name: string) {
  if (chain.env.dryRun && !(await chain.exists(pmMarket))) {
    log.info(`[dry-run] deposit ${chain.env.seedUsdc} ${chain.env.collateralSymbol} into ${name}`);
    return;
  }
  const key = pmMarket.toBase58();
  const day = utcDay();

  // A previous signed deposit must reach a terminal chain result before any new
  // deposit is considered. Receipts and spend survive process/container restarts.
  const previous = readPendingSeeds(chain.env.pendingSeedPath)[key];
  if (previous) {
    const recovery = await chain.recoverSubmission(previous.receipt);
    if (recovery.state === "confirmed") {
      creditSeed(chain.env.spendLedgerPath, key, previous.day, previous.amountUsdc);
      clearPendingSeed(chain.env.pendingSeedPath, key);
      log.info(`seed ${name}: previous submission ${previous.receipt.signature} confirmed`);
    } else {
      if (recovery.state !== "pending") clearPendingSeed(chain.env.pendingSeedPath, key);
      log.warn(
        `seed ${name}: previous submission ${previous.receipt.signature} is ${recovery.state}; no new deposit this run`,
      );
    }
    return;
  }

  const spentToday = spentOnDay(chain.env.spendLedgerPath);
  if (spentToday + chain.env.seedUsdc > chain.env.dailySeedCapUsdc) {
    log.warn(`daily seed cap reached (${spentToday}/${chain.env.dailySeedCapUsdc} USDC); skipping seed for ${name}`);
    return;
  }
  const m = await chain.pm.fetchMarket(pmMarket);
  if (BigInt(m.lZero.toString()) !== 0n) return;
  const ix = await chain.pm.ix.depositLiquidity({
    signer: chain.keeperKey,
    market: pmMarket,
    amount: new BN(Math.round(chain.env.seedUsdc * 1e6)),
  });
  try {
    await chain.send(`seed ${chain.env.seedUsdc} ${chain.env.collateralSymbol} -> ${name}`, [ix], 1_400_000, [], {
      retry: false,
      onSubmitted: (receipt) =>
        savePendingSeed(chain.env.pendingSeedPath, key, { receipt, day, amountUsdc: chain.env.seedUsdc }),
    });
    creditSeed(chain.env.spendLedgerPath, key, day, chain.env.seedUsdc);
    clearPendingSeed(chain.env.pendingSeedPath, key);
  } catch (e) {
    if (!(e instanceof TransactionSubmissionError)) throw e;
    const recovery = await chain.recoverSubmission(e.submission);
    if (recovery.state === "pending") {
      log.warn(`seed ${name}: ${e.submission.signature} still pending; no new deposit`);
      return;
    }
    if (recovery.state !== "confirmed") {
      clearPendingSeed(chain.env.pendingSeedPath, key);
      throw e;
    }
    creditSeed(chain.env.spendLedgerPath, key, day, chain.env.seedUsdc);
    clearPendingSeed(chain.env.pendingSeedPath, key);
    log.warn(`seed ${name}: ${e.submission.signature} confirmed after ambiguous response`);
  }
}

/** Record push-feed updates into open observation windows. */
export async function observe(chain: Chain): Promise<number> {
  const now = await chain.now();
  const markets = (await chain.strikeMarkets()).filter((m) => inWindow(m, now));
  if (markets.length === 0) return 0;
  const feeds = [...new Set(markets.map((m) => m.feedId))];
  const samples = new Map<string, FeedSample[]>();
  for (const f of feeds) samples.set(f, await chain.feedUpdates(f));
  const planned = planObservations(markets, samples);
  for (let i = 0; i < planned.length; i += OBS_PER_TX) {
    const batch = planned.slice(i, i + OBS_PER_TX);
    const ixs = await Promise.all(batch.map((p) => chain.ix.recordObservation(p.market.address, p.source, p.bucket)));
    const label = batch.map((p) => `${p.market.marketId.toString().slice(0, 6)}#${p.bucket}${p.replaces ? "*" : ""}`).join(",");
    try {
      await chain.send(`observe ${label}`, ixs, 60_000 * batch.length);
    } catch (e) {
      log.warn(`observe ${label}: ${(e as Error).message.slice(0, 200)}`);
    }
  }
  return planned.length;
}

/** Settle every eligible market; alert on starved windows. */
export async function settle(chain: Chain): Promise<number> {
  const now = await chain.now();
  const plan = planSettlements(await chain.strikeMarkets(), now);
  for (const m of plan.settle) {
    try {
      await chain.send(`settle ${m.marketId}`, [await chain.ix.settle(m.pmMarket)]);
    } catch (e) {
      log.warn(`settle ${m.marketId}: ${(e as Error).message.slice(0, 200)}`);
    }
  }
  for (const m of plan.starved) {
    log.warn(`market ${m.marketId} window closed with ${filledCount(m.filledMask, m.bucketCount)}/${m.minFilled} buckets; post earlier updates or wait for fallback`);
  }
  for (const m of plan.needsFallback) {
    log.error(`market ${m.marketId} needs admin fallback_settle (oracle window failed)`);
  }
  return plan.settle.length;
}

export async function monitor(chain: Chain): Promise<void> {
  const [sol, auth, usdc, markets, config] = await Promise.all([
    chain.conn.getBalance(chain.keeperKey),
    chain.conn.getBalance(chain.ix.authority),
    chain.tokenBalance(chain.keeperKey),
    chain.strikeMarkets().catch(() => []),
    chain.program.account.config.fetch(chain.ix.config).catch(() => null),
  ]);
  const open = markets.filter((m) => m.status === STATUS_OPEN).length;
  log.info(
    `monitor: keeper ${(sol / LAMPORTS_PER_SOL).toFixed(3)} SOL, ${usdc} ${chain.env.collateralSymbol}; authority ${(auth / LAMPORTS_PER_SOL).toFixed(3)} SOL; markets ${markets.length} (${open} open)`,
  );
  if (config) {
    log.info(
      `config: admin ${config.admin.toBase58()}, keeper ${config.keeper.toBase58()}, paused ${config.paused}, ` +
        `mint ${config.collateralMint.toBase58()}`,
    );
  } else {
    log.warn("config account not found");
  }
  if (sol < 0.5 * LAMPORTS_PER_SOL) log.warn("keeper SOL low (<0.5)");
  if (usdc < chain.env.seedUsdc) log.warn(`keeper ${chain.env.collateralSymbol} below one seed (${chain.env.seedUsdc})`);
}
