import type { Connection, Keypair, Transaction } from "@solana/web3.js";
import { ASSETS, isFilled, windowEnd, STATUS_OPEN } from "@strike/sdk";
import type { Chain } from "./chain";
import { log } from "./log";
import type { StrikeMarketView } from "./chain";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PythSolanaReceiver } = require("@pythnetwork/pyth-solana-receiver");

const MAX_BUCKETS_PER_RUN = 3;
const MAX_MARKETS_PER_RUN = 3;
const BUCKET_SETTLE_SLACK_SECS = 5;
const PER_REQUEST_TIMEOUT_MS = 20_000;

export interface BackfillBucket {
  bucket: number;
  targetTs: number;
}

function planBackfill(m: StrikeMarketView, now: number): BackfillBucket[] {
  if (m.status !== STATUS_OPEN) return [];
  const end = windowEnd(m.obsStartTs, m.bucketSecs, m.bucketCount);
  if (now > end + m.fallbackDelaySecs) return [];
  const out: BackfillBucket[] = [];
  for (let bucket = 0; bucket < m.bucketCount; bucket++) {
    const start = m.obsStartTs + bucket * m.bucketSecs;
    const stop = start + m.bucketSecs;
    if (stop + BUCKET_SETTLE_SLACK_SECS > now) break;
    if (isFilled(m.filledMask, bucket)) continue;
    out.push({ bucket, targetTs: start + Math.floor(m.bucketSecs / 2) });
    if (out.length >= MAX_BUCKETS_PER_RUN) break;
  }
  return out;
}

export async function fetchHermesUpdate(
  hermesUrl: string,
  apiKey: string,
  feedId: string,
  timestamp: number,
  fetchImpl: typeof fetch = fetch,
): Promise<{ binary: string; publishTime: number } | null> {
  const url = new URL(`${hermesUrl.replace(/\/$/, "")}/v2/updates/price/${timestamp}`);
  url.searchParams.append("ids[]", `0x${feedId.replace(/^0x/, "")}`);
  url.searchParams.set("encoding", "base64");
  url.searchParams.set("parsed", "true");
  const res = await fetchImpl(url, {
    headers: { authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(PER_REQUEST_TIMEOUT_MS),
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Hermes HTTP ${res.status}`);
  const body = (await res.json()) as {
    binary?: { encoding?: string; data?: string[] };
    parsed?: { id?: string; price?: { publish_time?: number } }[];
  };
  const binary = body.binary?.data?.[0];
  const parsed = body.parsed?.[0];
  if (body.binary?.encoding !== "base64" || !binary || !parsed?.price?.publish_time) return null;
  return { binary, publishTime: Number(parsed.price.publish_time) };
}

/** One authenticated historical request at startup; logs no credential material. */
export async function probeBackfill(chain: Chain): Promise<string> {
  if (!chain.env.hermesUrl || !chain.env.hermesApiKey) return "disabled";
  const target = (await chain.now()) - 120;
  const update = await fetchHermesUpdate(chain.env.hermesUrl, chain.env.hermesApiKey, ASSETS.SOL.feedId, target);
  return update ? `ok, publish_time=${update.publishTime}` : "ok, no update";
}

interface PythBuilder {
  addPostPriceUpdates(data: string[]): Promise<void>;
  addPriceConsumerInstructions(
    fn: (getAccount: (feedId: string) => import("@solana/web3.js").PublicKey) => Promise<
      { instruction: import("@solana/web3.js").TransactionInstruction; signers: Keypair[] }[]
    >,
  ): Promise<void>;
  buildLegacyTransactions(args: { computeUnitPriceMicroLamports: number; tightComputeBudget: boolean }): {
    tx: Transaction;
    signers: Keypair[];
  }[];
}

interface PythReceiver {
  newTransactionBuilder(config: { closeUpdateAccounts: boolean }): PythBuilder;
}

export async function backfillObservations(chain: Chain): Promise<number> {
  const env = chain.env;
  if (!env.hermesUrl || !env.hermesApiKey) return 0;
  const now = await chain.now();
  const markets = (await chain.strikeMarkets()).filter((m) => m.status === STATUS_OPEN).slice(0, MAX_MARKETS_PER_RUN);
  const wallet = {
    publicKey: chain.env.keeper.publicKey,
    signTransaction: async (tx: Transaction) => (tx.partialSign(chain.env.keeper), tx),
    signAllTransactions: async (txs: Transaction[]) => (txs.forEach((tx) => tx.partialSign(chain.env.keeper)), txs),
  };
  const Receiver = PythSolanaReceiver as new (opts: { connection: Connection; wallet: typeof wallet }) => PythReceiver;
  const receiver = new Receiver({ connection: chain.conn, wallet });
  let recorded = 0;

  for (const market of markets) {
    for (const item of planBackfill(market, now)) {
      const bucketStart = market.obsStartTs + item.bucket * market.bucketSecs;
      const bucketEnd = bucketStart + market.bucketSecs;
      try {
        const update = await fetchHermesUpdate(env.hermesUrl, env.hermesApiKey, market.feedId, item.targetTs);
        if (!update || update.publishTime < bucketStart || update.publishTime >= bucketEnd) continue;
        const builder = receiver.newTransactionBuilder({ closeUpdateAccounts: true });
        await builder.addPostPriceUpdates([update.binary]);
        await builder.addPriceConsumerInstructions(async (getPriceUpdateAccount) => [
          {
            instruction: await chain.ix.recordObservation(
              market.address,
              getPriceUpdateAccount(market.feedId),
              item.bucket,
            ),
            signers: [],
          },
        ]);
        const transactions = builder.buildLegacyTransactions({
          computeUnitPriceMicroLamports: 10_000,
          tightComputeBudget: true,
        });
        for (const { tx, signers } of transactions) {
          await chain.send(
            `backfill ${market.marketId.toString().slice(0, 6)}#${item.bucket}`,
            tx.instructions,
            1_400_000,
            [],
            { retry: false, signers },
          );
        }
        recorded++;
        log.info(`backfill ${market.marketId} bucket ${item.bucket} at ${update.publishTime}`);
      } catch (e) {
        log.warn(`backfill ${market.marketId} bucket ${item.bucket}: ${(e as Error).message.slice(0, 200)}`);
      }
    }
  }
  return recorded;
}

export { planBackfill };
