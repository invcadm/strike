import { Keypair, PublicKey } from "@solana/web3.js";
import { ASSETS, PM_AMM_PROGRAM_ID } from "@strike/sdk";
import { backfillObservations, probeBackfill } from "./backfill";
import { Chain } from "./chain";
import { e2e } from "./e2e";
import { assertInitKeySeparation, loadEnv } from "./env";
import { createSeries, monitor, observe, seedIfEmpty, settle } from "./jobs";
import { assertPendingSeedLedgerWritable, assertSpendLedgerWritable } from "./ledger";
import { log } from "./log";

const USAGE = `strike keeper

  node keeper/dist/index.js [command] [--series daily|fast] [--assets SOL,ETH] [--seed 5000] [--dry-run] [--no-create]

commands:
  init      create the Strike Config once; installs STRIKE_CONFIG_ADMIN atomically
  run       (default) loop all jobs: create, observe (10s), settle (30s), monitor (60s)
  create    create the next series once
  seed      seed one empty pm-AMM market: seed <PM_MARKET_PUBKEY>
  observe   record observations once
  settle    settle eligible markets once
  status    print balances and markets
  pause     pause new market creation
  unpause   resume new market creation
  set-admin rotate the config admin to another pubkey
  verify-config verify deployed Config against STRIKE_CONFIG_ADMIN and reviewed limits
  e2e       devnet fast cycle: create, seed, 2 burners trade, observe, settle, claim, assert

env: RPC_URL, RPC_FALLBACK_URL, KEEPER_KEYPAIR, COLLATERAL_MINT, STRIKE_SERIES, STRIKE_ASSETS,
     STRIKE_SEED_USDC, STRIKE_IDL, DRY_RUN=1, STRIKE_INIT_PAYER_KEYPAIR_JSON,
     STRIKE_CONFIG_ADMIN, STRIKE_ADMIN_KEYPAIR_JSON`;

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

async function requireAdminSigner(chain: Chain): Promise<Keypair> {
  const env = chain.env;
  const config = await chain.program.account.config.fetch(chain.ix.config);
  const currentAdmin = new PublicKey(config.admin.toString());
  const signer = env.adminKeypair ?? (currentAdmin.equals(chain.keeperKey) ? env.keeper : undefined);
  if (!signer) {
    throw new Error(
      `Config admin ${currentAdmin.toBase58()} has no direct private signer; use multisig tooling or set STRIKE_ADMIN_KEYPAIR_JSON`,
    );
  }
  if (!signer.publicKey.equals(currentAdmin)) {
    throw new Error(`STRIKE_ADMIN_KEYPAIR_JSON is ${signer.publicKey.toBase58()}, not Config.admin ${currentAdmin.toBase58()}`);
  }
  return signer;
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
    assertPendingSeedLedgerWritable(env.pendingSeedPath);
    assertSpendLedgerWritable(env.spendLedgerPath);
  }

  switch (cmd) {
    case "init": {
      if (await chain.exists(chain.ix.config)) {
        log.info(`config already exists at ${chain.ix.config.toBase58()}`);
        return;
      }
      assertInitKeySeparation(env);
      const ix = await chain.ix.initConfig(
        env.initPayer.publicKey,
        {
          keeper: chain.keeperKey,
          collateralMint: env.collateralMint,
          allowedFeeds: env.assets.map((a) => ASSETS[a].feedId),
          bucketSecs: env.windowBucketSecs,
          bucketCount: env.windowBucketCount,
          minFilled: env.windowMinFilled,
          maxConfBps: env.maxConfBps,
          settleGraceSecs: env.settleGraceSecs,
          fallbackDelaySecs: env.fallbackDelaySecs,
        },
        env.configAdmin,
      );
      log.info(
        `init_config: payer ${env.initPayer.publicKey.toBase58()}, admin ${env.configAdmin.toBase58()}, ` +
          `${env.windowBucketCount} buckets x ${env.windowBucketSecs}s, min_filled ${env.windowMinFilled}, ` +
          `max_conf ${env.maxConfBps}bps, grace ${env.settleGraceSecs}s, fallback ${env.fallbackDelaySecs}s`,
      );
      await chain.send("init_config", [ix], 400_000, [], { payer: env.initPayer });
      return;
    }
    case "e2e":
      return e2e(chain);
    case "create":
      return createSeries(chain);
    case "seed": {
      const pm = argv[1] && !argv[1].startsWith("--") ? argv[1] : undefined;
      if (!pm) {
        log.error("usage: node keeper/dist/index.js seed <PM_MARKET_PUBKEY>");
        process.exitCode = 1;
        return;
      }
      await seedIfEmpty(chain, new PublicKey(pm), `manual-${pm.slice(0, 6)}`);
      return;
    }
    case "observe":
      log.info(`planned ${await observe(chain)} observations`);
      return;
    case "settle":
      log.info(`settled ${await settle(chain)} markets`);
      return;
    case "status":
      return monitor(chain);
    case "verify-config": {
      const config = await chain.program.account.config.fetch(chain.ix.config);
      const checks: [string, unknown, unknown][] = [
        ["admin", config.admin.toBase58(), env.configAdmin.toBase58()],
        ["keeper", config.keeper.toBase58(), chain.keeperKey.toBase58()],
        ["collateral mint", config.collateralMint.toBase58(), env.collateralMint.toBase58()],
        ["pm-AMM program", config.pmAmmProgram.toBase58(), PM_AMM_PROGRAM_ID.toBase58()],
        ["bucket seconds", config.bucketSecs, env.windowBucketSecs],
        ["bucket count", config.bucketCount, env.windowBucketCount],
        ["minimum filled", config.minFilled, env.windowMinFilled],
        ["max confidence bps", config.maxConfBps, env.maxConfBps],
        ["settle grace seconds", config.settleGraceSecs, env.settleGraceSecs],
        ["fallback delay seconds", config.fallbackDelaySecs, env.fallbackDelaySecs],
      ];
      const failed = checks.filter(([, actual, expected]) => actual !== expected);
      for (const [name, actual, expected] of checks) {
        log.info(`config ${failed.some(([n]) => n === name) ? "FAIL" : "ok"} ${name}: ${String(actual)}`);
        if (actual !== expected) log.error(`config expected ${name}: ${String(expected)}`);
      }
      if (failed.length) throw new Error(`deployed config mismatch in ${failed.map(([name]) => name).join(", ")}`);
      if (config.paused) throw new Error("deployed config is paused");
      log.info(`config verified at ${chain.ix.config.toBase58()}`);
      return;
    }
    case "pause":
    case "unpause": {
      const signer = await requireAdminSigner(chain);
      const ix = await chain.ix.setPaused(signer.publicKey, cmd === "pause");
      await chain.send(cmd, [ix], 400_000, [], { payer: signer });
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
      const signer = await requireAdminSigner(chain);
      const ix = await chain.ix.setAdmin(signer.publicKey, new PublicKey(next));
      await chain.send(`set_admin -> ${next}`, [ix], 400_000, [], { payer: signer });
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
