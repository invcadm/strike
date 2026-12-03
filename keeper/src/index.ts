import { PublicKey } from "@solana/web3.js";
import { ASSETS } from "@strike/sdk";
import { backfillObservations, probeBackfill } from "./backfill";
import { Chain } from "./chain";
import { e2e } from "./e2e";
import { loadEnv } from "./env";
import { createSeries, monitor, observe, settle } from "./jobs";
import { assertLedgerWritable } from "./ledger";
import { log } from "./log";

const USAGE = `strike keeper

  node keeper/dist/index.js [command] [--series daily|fast] [--assets SOL,ETH] [--seed 5000] [--dry-run] [--no-create]

commands:
  init      create the Strike Config once (admin = keeper; --series fast uses the 5-bucket window)
  run       (default) loop all jobs: create, observe (10s), settle (30s), monitor (60s)
  create    create the next series once
  observe   record observations once
  settle    settle eligible markets once
  status    print balances and markets
  pause     pause new market creation
  unpause   resume new market creation
  set-admin rotate the config admin to another pubkey
  e2e       devnet fast cycle: create, seed, 2 burners trade, observe, settle, claim, assert

env: RPC_URL, RPC_FALLBACK_URL, KEEPER_KEYPAIR, COLLATERAL_MINT, STRIKE_SERIES, STRIKE_ASSETS,
     STRIKE_SEED_USDC, STRIKE_IDL, DRY_RUN=1`;

function every(label: string, ms: number, fn: () => Promise<unknown>) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await fn();
    } catch (e) {
      log.error(`${label}: ${(e as Error).stack ?? e}`);
    } finally {
      running = false;
    }
  };
  void tick();
  return setInterval(tick, ms);
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(USAGE);
    return;
  }
  const cmd = argv[0] && !argv[0].startsWith("--") ? argv[0] : "run";
  const env = loadEnv(argv);
  const chain = new Chain(env);
  log.info(
    `keeper ${chain.keeperKey.toBase58()} series=${env.series} assets=${env.assets.join(",")} seed=${env.seedUsdc} rpc=${env.rpcUrl}${env.dryRun ? " DRY-RUN" : ""}`,
  );
  if (cmd !== "status" && cmd !== "e2e") {
    await chain.assertCluster();
    assertLedgerWritable(env.pendingSeedPath);
    assertLedgerWritable(env.spendLedgerPath);
  }

  switch (cmd) {
    case "init": {
      if (await chain.exists(chain.ix.config)) {
        log.info(`config already exists at ${chain.ix.config.toBase58()}`);
        return;
      }
      const ix = await chain.ix.initConfig(chain.keeperKey, {
        keeper: chain.keeperKey,
        collateralMint: env.collateralMint,
        allowedFeeds: env.assets.map((a) => ASSETS[a].feedId),
        bucketSecs: env.windowBucketSecs,
        bucketCount: env.windowBucketCount,
        minFilled: env.windowMinFilled,
        maxConfBps: env.maxConfBps,
        settleGraceSecs: env.settleGraceSecs,
        fallbackDelaySecs: env.fallbackDelaySecs,
      });
      log.info(
        `init_config: ${env.windowBucketCount} buckets x ${env.windowBucketSecs}s, min_filled ${env.windowMinFilled}, ` +
          `max_conf ${env.maxConfBps}bps, grace ${env.settleGraceSecs}s, fallback ${env.fallbackDelaySecs}s`,
      );
      await chain.send("init_config", [ix]);
      return;
    }
    case "e2e":
      return e2e(chain);
    case "create":
      return createSeries(chain);
    case "observe":
      log.info(`planned ${await observe(chain)} observations`);
      return;
    case "settle":
      log.info(`settled ${await settle(chain)} markets`);
      return;
    case "status":
      return monitor(chain);
    case "pause":
    case "unpause": {
      const ix = await chain.ix.setPaused(chain.keeperKey, cmd === "pause");
      await chain.send(cmd, [ix]);
      return;
    }
    case "set-admin": {
      const next = argv[1] && !argv[1].startsWith("--") ? argv[1] : undefined;
      if (!next) {
        log.error("usage: node keeper/dist/index.js set-admin <PUBKEY>");
        process.exitCode = 1;
        return;
      }
      if (next === chain.keeperKey.toBase58()) {
        log.warn("new admin equals the current admin; nothing to rotate");
      }
      const ix = await chain.ix.setAdmin(chain.keeperKey, new PublicKey(next));
      await chain.send(`set_admin -> ${next}`, [ix]);
      return;
    }
    case "run":
      if (env.createEnabled) every("create", env.createEveryMs, () => createSeries(chain));
      else log.info("create job disabled (--no-create)");
      every("observe", env.observeEveryMs, () => observe(chain));
      if (env.hermesUrl && env.hermesApiKey) {
        every("backfill", 60_000, () => backfillObservations(chain));
        void probeBackfill(chain)
          .then((result) => log.info(`historical backfill credential check: ${result}`))
          .catch((e) => log.warn(`historical backfill credential check failed: ${(e as Error).message.slice(0, 160)}`));
      } else {
        log.warn("historical observation backfill disabled: set PYTH_CORE_API_KEY (and optional PYTH_HERMES_URL)");
      }
      every("settle", env.settleEveryMs, () => settle(chain));
      every("monitor", env.monitorEveryMs, () => monitor(chain));
      return new Promise(() => undefined);
    default:
      console.log(USAGE);
      process.exitCode = 1;
  }
}

main().catch((e) => {
  log.error((e as Error).stack ?? String(e));
  process.exit(1);
});
