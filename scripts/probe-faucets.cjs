// Hunt for a devnet SOL source that works headlessly (no browser, no login).
//   node scripts/probe-faucets.cjs [pubkey]
const { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } = require("@solana/web3.js");

const pubkey = process.argv[2]
  ? new PublicKey(process.argv[2])
  : Keypair.fromSecretKey(
      Uint8Array.from(require("fs").readFileSync(require("path").join(__dirname, "../keys/keeper.json"), "utf8")),
    ).publicKey;

async function tryRpcAirdrop(url, lamports = LAMPORTS_PER_SOL) {
  try {
    const conn = new Connection(url, "confirmed");
    const sig = await conn.requestAirdrop(pubkey, lamports);
    return { ok: true, sig };
  } catch (e) {
    return { ok: false, err: String(e.message ?? e).split("\n")[0].slice(0, 140) };
  }
}

async function tryHttp(url, opts) {
  try {
    const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(20000) });
    const text = (await res.text()).slice(0, 200);
    return { ok: res.ok, status: res.status, text };
  } catch (e) {
    return { ok: false, err: String(e.message ?? e).slice(0, 140) };
  }
}

async function main() {
  console.log(`wallet ${pubkey.toBase58()}\n`);

  const rpcs = [
    "https://api.devnet.solana.com",
    "https://rpc.ankr.com/solana_devnet",
    "https://devnet.helius-rpc.com",
    "https://api.devnet.solana.com/", // trailing slash variant
    "https://solana-devnet.g.alchemy.com/v2/demo",
    "https://devnet.rpcpool.com",
  ];
  for (const u of rpcs) console.log(`rpc airdrop ${u} ->`, JSON.stringify(await tryRpcAirdrop(u)));

  console.log("");
  const http = [
    ["pm-amm faucet role=player", "https://pm-amm-devnet.vercel.app/api/faucet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: pubkey.toBase58(), role: "player" }) }],
    ["pm-amm faucet plain", "https://pm-amm-devnet.vercel.app/api/faucet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: pubkey.toBase58() }) }],
    ["triangleplatform", "https://faucet.triangleplatform.com/solana/devnet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: pubkey.toBase58() }) }],
    ["solfaucet", "https://solfaucet.com/api/request", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: pubkey.toBase58(), network: "devnet" }) }],
    ["faucet.solana.com", "https://faucet.solana.com/api/request", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: pubkey.toBase58(), network: "devnet", amount: 1 }) }],
  ];
  for (const [name, url, opts] of http) console.log(`http ${name} ->`, JSON.stringify(await tryHttp(url, opts)));

  const conn = new Connection("https://api.devnet.solana.com");
  console.log(`\nbalance ${(await conn.getBalance(pubkey)) / LAMPORTS_PER_SOL} SOL`);
}
main().catch((e) => (console.error(e), process.exit(1)));
