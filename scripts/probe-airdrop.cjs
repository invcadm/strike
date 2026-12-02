// Probe devnet RPCs for a working requestAirdrop, plus faucet.solana.com's API schema.
//   node scripts/probe-airdrop.cjs <pubkey>
const { Connection, PublicKey, LAMPORTS_PER_SOL } = require("@solana/web3.js");

const pubkey = new PublicKey(process.argv[2]);
const ENDPOINTS = [
  "https://solana-devnet.g.alchemy.com/v2/demo",
  "https://api.devnet.solana.com",
  "https://devnet.drpc.org",
  "https://solana-devnet.public.blastapi.io",
  "https://rpc.ankr.com/solana_devnet",
  "https://devnet.rpcpool.com",
  "https://solana-devnet.nodereal.io",
  "https://devnet.genesysgo.net",
  "https://api.devnet.solana.com",
];

async function main() {
  for (const url of ENDPOINTS) {
    const host = new URL(url).host;
    let bal = "?";
    try {
      bal = (await new Connection(url).getBalance(pubkey)) / LAMPORTS_PER_SOL;
    } catch (e) {
      bal = `err:${String(e.message).split("\n")[0].slice(0, 60)}`;
    }
    let air;
    try {
      const sig = await new Connection(url).requestAirdrop(pubkey, LAMPORTS_PER_SOL);
      air = `OK ${sig.slice(0, 16)}...`;
    } catch (e) {
      air = String(e.message ?? e).split("\n")[0].slice(0, 90);
    }
    console.log(`${host.padEnd(45)} bal=${String(bal).padEnd(10)} airdrop=${air}`);
  }

  const bodies = [
    { walletAddress: pubkey.toBase58(), amount: 1, network: "devnet" },
    { wallet: pubkey.toBase58(), amount: 1, network: "devnet" },
    { pubkey: pubkey.toBase58(), amount: 1, network: "devnet" },
    { account: pubkey.toBase58(), amount: 1, network: "devnet" },
  ];
  for (const body of bodies) {
    try {
      const res = await fetch("https://faucet.solana.com/api/request", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      });
      console.log(`faucet.solana.com ${JSON.stringify(body).slice(0, 60)} -> ${res.status} ${(await res.text()).slice(0, 120)}`);
    } catch (e) {
      console.log(`faucet.solana.com -> err ${String(e.message).slice(0, 80)}`);
    }
  }
}
main().catch((e) => (console.error(e), process.exit(1)));
