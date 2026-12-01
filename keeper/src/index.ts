import { Chain } from "./chain";
import { loadEnv } from "./env";
import { createSeries, monitor, observe, settle } from "./jobs";
import { log } from "./log";

const USAGE = `strike keeper

  node keeper/dist/index.js [command] [--series daily|fast] [--assets SOL,ETH] [--seed 5000] [--dry-run]

commands:
  run       (default) loop all jobs: create, observe (10s), settle (30s), monitor (60s)
  create    create the next series once
  observe   record observations once
  settle    settle eligible markets once
  status    print balances and markets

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

  switch (cmd) {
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
    case "run":
      every("create", env.createEveryMs, () => createSeries(chain));
      every("observe", env.observeEveryMs, () => observe(chain));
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
