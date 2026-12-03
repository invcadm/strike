import { Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import { ASSETS, buildLadder, lowerMedian, verdict, windowEnd, DIRECTION_BELOW } from "@strike/sdk";
import { BN, Chain } from "./chain";
import { observe, settle } from "./jobs";
import { log } from "./log";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const spl = require("@solana/spl-token");

const FAUCET = "https://pm-amm-devnet.vercel.app/api/faucet";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function faucet(wallet: PublicKey) {
  const res = await fetch(FAUCET, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet: wallet.toBase58(), role: "player" }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`faucet ${res.status}: ${JSON.stringify(body)}`);
  return body;
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`E2E ASSERTION FAILED: ${msg}`);
  log.info(`ok: ${msg}`);
}

/**
 * Devnet fast-series cycle (plan §11.4): create a ~6 min market, seed, two burners trade
 * opposite sides, observe the window from Pyth push feeds, settle, claim, assert.
 */
export async function e2e(chain: Chain): Promise<void> {
  const env = chain.env;
  if (env.cluster !== "devnet") throw new Error("e2e is devnet-only; refusing to create or seed markets");
  await chain.assertCluster();
  const now = await chain.now();
  const spot = await chain.spot("SOL");
  const endTs = now + 360;
  const [entry] = buildLadder({
    asset: "SOL",
    spot: spot.price,
    nowTs: now,
    tradingEndTs: endTs,
    offsets: [0.0005],
    directions: [DIRECTION_BELOW],
    tick: 0.01,
    minFairP: 0,
    maxFairP: 1,
    salt: `e2e-${now}`,
  });
  log.info(`e2e: ${entry.name} spot=${spot.price} p=${entry.fairP.toFixed(3)}`);

  const pmMarket = chain.ix.pmMarket(entry.marketId);
  const sm = chain.ix.strikeMarket(pmMarket);
  await chain.send("e2e create", [
    SystemProgram.transfer({ fromPubkey: chain.keeperKey, toPubkey: chain.ix.authority, lamports: env.authorityTopUpLamports }),
    chain.createAtaIx(chain.ix.authority),
    await chain.ix.createStrikeMarket(chain.keeperKey, env.collateralMint, {
      marketId: entry.marketId,
      feedId: ASSETS.SOL.feedId,
      strikeRaw: entry.strikeRaw,
      strikeExpo: entry.strikeExpo,
      direction: entry.direction,
      tradingEndTs: entry.tradingEndTs,
      initialPriceBps: entry.initialPriceBps,
      name: entry.name,
    }),
  ]);
  await chain.send(
    "e2e seed",
    [
      await chain.pm.ix.depositLiquidity({
        signer: chain.keeperKey,
        market: pmMarket,
        amount: new BN(env.seedUsdc * 1e6),
      }),
    ],
    1_400_000,
    [],
    { retry: false },
  );

  const a = Keypair.generate();
  const b = Keypair.generate();
  for (const kp of [a, b]) {
    const f = await faucet(kp.publicKey);
    await chain.conn.confirmTransaction(f.signature, "confirmed");
  }
  await sleep(2000);
  const yesMint = chain.pm.yesMint(pmMarket);
  const noMint = chain.pm.noMint(pmMarket);
  const trade = async (kp: Keypair, direction: string) => {
    const ix = await chain.pm.ix.swap({
      signer: kp.publicKey,
      market: pmMarket,
      direction,
      amountIn: new BN(10_000_000),
      minOutput: new BN(0),
      creatorAuthority: chain.ix.authority,
    });
    const atas = [yesMint, noMint].map((mint: PublicKey) =>
      spl.createAssociatedTokenAccountIdempotentInstruction(kp.publicKey, chain.ata(kp.publicKey, mint), kp.publicKey, mint),
    );
    await chain.send(`e2e ${direction} by ${kp.publicKey.toBase58().slice(0, 6)}`, [...atas, ix], 400_000, [kp], {
      retry: false,
    });
  };
  await trade(a, "usdcToYes");
  await trade(b, "usdcToNo");

  const view0 = (await chain.strikeMarkets()).find((m) => m.address.equals(sm));
  assert(view0, "strike market is listed");
  const end = windowEnd(view0.obsStartTs, view0.bucketSecs, view0.bucketCount);
  log.info(`e2e: waiting for trading end ${new Date(endTs * 1000).toISOString()} and window end ${new Date(end * 1000).toISOString()}`);

  for (;;) {
    const t = await chain.now();
    if (t >= end + view0.settleGraceSecs) break;
    if (t >= endTs) await observe(chain).catch((e) => log.warn(`observe: ${e.message}`));
    await sleep(10_000);
  }
  await observe(chain).catch(() => undefined);
  await settle(chain);

  const view = (await chain.strikeMarkets()).find((m) => m.address.equals(sm))!;
  const pm = await chain.pm.fetchMarket(pmMarket);
  const median = lowerMedian(view.prices, view.filledMask, view.bucketCount);
  assert(view.status === 1, `settled (status=${view.status})`);
  assert(median !== null && view.settlePrice === median, "settle price is the lower median");
  assert(view.winningSide === verdict(view.direction, median!, view.strikePrice), "verdict matches rule");
  assert(pm.resolved && pm.winningSide === view.winningSide, `pm-AMM winning_side matches (${pm.winningSide})`);

  const winner = view.winningSide === 1 ? a : b;
  const winMint = view.winningSide === 1 ? yesMint : noMint;
  const tokens = BigInt((await chain.conn.getTokenAccountBalance(chain.ata(winner.publicKey, winMint))).value.amount);
  const before = BigInt((await chain.conn.getTokenAccountBalance(chain.ata(winner.publicKey))).value.amount);
  await chain.send("e2e claim", [await chain.pm.ix.claimWinnings({ signer: winner.publicKey, market: pmMarket })], 400_000, [winner]);
  const after = BigInt((await chain.conn.getTokenAccountBalance(chain.ata(winner.publicKey))).value.amount);
  assert(after - before === tokens, `winner received ${tokens} raw collateral units for ${tokens} winning tokens`);
  log.info(`E2E PASSED: ${entry.name} median=${median} side=${view.winningSide} proof=${sm.toBase58()}`);
}
