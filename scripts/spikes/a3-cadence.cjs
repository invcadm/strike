// Spike A3 (part 2): measure push-feed update cadence on devnet.
//   node spikes/a3-cadence.cjs [seconds=180] [program=compat|core]
const { Connection, PublicKey } = require("@solana/web3.js");
const { decodePriceUpdateV2, feedAccount, FEEDS } = require("./a3-feeds.cjs");

const PROGRAMS = {
  core: new PublicKey("pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT"),
  compat: new PublicKey("pyt2F414BA6dPttK6RddPZUdHfapoBN24GL5wbrPCou"),
};

async function main() {
  const secs = Number(process.argv[2] || 180);
  const prog = PROGRAMS[process.argv[3] || "compat"];
  const conn = new Connection(process.env.RPC_URL || "https://api.devnet.solana.com", "confirmed");
  const addrs = Object.entries(FEEDS).map(([sym, hex]) => [sym, feedAccount(prog, hex)]);
  const seen = Object.fromEntries(addrs.map(([s]) => [s, new Set()]));
  const end = Date.now() + secs * 1000;
  while (Date.now() < end) {
    try {
      const infos = await conn.getMultipleAccountsInfo(addrs.map(([, a]) => a));
      infos.forEach((info, i) => {
        if (info) seen[addrs[i][0]].add(decodePriceUpdateV2(info.data).publishTime);
      });
    } catch (e) {
      console.error(`rpc error: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  for (const [sym, set] of Object.entries(seen)) {
    const ts = [...set].sort((a, b) => a - b);
    const gaps = ts.slice(1).map((t, i) => t - ts[i]);
    console.log(`${sym}: ${ts.length} distinct updates in ${secs}s; gaps=${JSON.stringify(gaps)}`);
  }
}
main().catch((e) => (console.error(e), process.exit(1)));
