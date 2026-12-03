import { LAMPORTS_PER_SOL, SystemProgram } from "@solana/web3.js";
import { ASSETS, STATUS_OPEN, filledCount } from "@strike/sdk";
import { BN, Chain } from "./chain";
import { log } from "./log";
import { inWindow, planObservations, planSettlements, FeedSample } from "./plan";
import { planLadder, plannedExpiry } from "./schedule";

const MAX_SPOT_AGE_SECS = 300;
const OBS_PER_TX = 6;

/**
 * Rolling per-UTC-day seed budget. In-process only: a keeper restart resets it, so
 * keep STRIKE_DAILY_SEED_CAP_USDC well below what you can afford to lose and pair
 * it with an on-chain/keeper-wallet balance ceiling.
 */
let seedDay = new Date().toISOString().slice(0, 10);
let seededTodayUsdc = 0;
function rollSeedDay(): void {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== seedDay) {
    seedDay = today;
    seededTodayUsdc = 0;
  }
}

let configCache: { maxConfBps: number } | null = null;
async function maxConfBps(chain: Chain): Promise<number> {
  if (!configCache) {
    const c = await chain.program.account.config.fetch(chain.ix.config);
    configCache = { maxConfBps: c.maxConfBps };
  }
  return configCache.maxConfBps;
}

/** Create today's (or the next fast) series if missing, then seed liquidity. Idempotent. */
export async function createSeries(chain: Chain): Promise<void> {
  const env = chain.env;
  const now = await chain.now();
  const endTs = plannedExpiry(env.series, now, env.dailyHourUtc, env.fastDurationSecs);
  for (const asset of env.assets) {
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

async function seedIfEmpty(chain: Chain, pmMarket: import("@solana/web3.js").PublicKey, name: string) {
  if (chain.env.dryRun && !(await chain.exists(pmMarket))) {
    log.info(`[dry-run] deposit ${chain.env.seedUsdc} ${chain.env.collateralSymbol} into ${name}`);
    return;
  }
  rollSeedDay();
  if (seededTodayUsdc + chain.env.seedUsdc > chain.env.dailySeedCapUsdc) {
    log.warn(
      `daily seed cap reached (${seededTodayUsdc}/${chain.env.dailySeedCapUsdc} USDC); skipping seed for ${name}`,
    );
    return;
  }
  const m = await chain.pm.fetchMarket(pmMarket);
  if (BigInt(m.lZero.toString()) !== 0n) return;
  const ix = await chain.pm.ix.depositLiquidity({
    signer: chain.keeperKey,
    market: pmMarket,
    amount: new BN(Math.round(chain.env.seedUsdc * 1e6)),
  });
  await chain.send(`seed ${chain.env.seedUsdc} ${chain.env.collateralSymbol} -> ${name}`, [ix], 1_400_000);
  seededTodayUsdc += chain.env.seedUsdc;
}

/** Record push-feed updates into open observation windows. */
export async function observe(chain: Chain): Promise<number> {
  const now = await chain.now();
  const markets = (await chain.strikeMarkets()).filter((m) => inWindow(m, now));
  if (markets.length === 0) return 0;
  const feeds = [...new Set(markets.map((m) => m.feedId))];
  const samples = new Map<string, FeedSample[]>();
  for (const f of feeds) samples.set(f, await chain.feedUpdates(f));
  const conf = await maxConfBps(chain);
  const planned = planObservations(markets, samples, () => conf);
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
  const [sol, auth, usdc, markets] = await Promise.all([
    chain.conn.getBalance(chain.keeperKey),
    chain.conn.getBalance(chain.ix.authority),
    chain.tokenBalance(chain.keeperKey),
    chain.strikeMarkets().catch(() => []),
  ]);
  const open = markets.filter((m) => m.status === STATUS_OPEN).length;
  log.info(
    `monitor: keeper ${(sol / LAMPORTS_PER_SOL).toFixed(3)} SOL, ${usdc} ${chain.env.collateralSymbol}; authority ${(auth / LAMPORTS_PER_SOL).toFixed(3)} SOL; markets ${markets.length} (${open} open)`,
  );
  if (sol < 0.5 * LAMPORTS_PER_SOL) log.warn("keeper SOL low (<0.5)");
  if (usdc < chain.env.seedUsdc) log.warn(`keeper ${chain.env.collateralSymbol} below one seed (${chain.env.seedUsdc})`);
}
