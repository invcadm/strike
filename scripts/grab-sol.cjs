// Space out Alchemy demo-key airdrops (the only devnet faucet that still answers).
//   node scripts/grab-sol.cjs <pubkey> [targetSol] [secondsBetween]
const { Connection, PublicKey, LAMPORTS_PER_SOL } = require("@solana/web3.js");

const pubkey = new PublicKey(process.argv[2]);
const target = Number(process.argv[3] ?? 5);
const gap = Number(process.argv[4] ?? 75) * 1000;
const FAUCET = "https://solana-devnet.g.alchemy.com/v2/demo";
const READER = "https://api.devnet.solana.com";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const balance = async () => new Connection(READER).getBalance(pubkey).catch(() => null);

async function main() {
  let bal = (await balance()) ?? 0;
  console.log(`start ${bal / LAMPORTS_PER_SOL} SOL`);
  for (let i = 1; i <= 12 && bal / LAMPORTS_PER_SOL < target; i++) {
    try {
      const sig = await new Connection(FAUCET).requestAirdrop(pubkey, LAMPORTS_PER_SOL);
      await new Connection(READER).confirmTransaction(sig, "confirmed").catch(() => undefined);
      console.log(`[${new Date().toISOString()}] airdrop ok ${sig.slice(0, 16)}...`);
    } catch (e) {
      console.log(`[${new Date().toISOString()}] attempt ${i}: ${String(e.message ?? e).split("\n")[0].slice(0, 80)}`);
    }
    await sleep(gap);
    bal = (await balance()) ?? bal;
    console.log(`  balance ${bal / LAMPORTS_PER_SOL} SOL`);
  }
  console.log(`done ${bal / LAMPORTS_PER_SOL} SOL`);
}
main().catch((e) => (console.error(e), process.exit(1)));
