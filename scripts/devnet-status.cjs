// Devnet snapshot: every Strike market, its pm-AMM state, and explorer links.
//   node scripts/devnet-status.cjs
const fs = require("fs");
const path = require("path");
const { Connection } = require("@solana/web3.js");
const anchor = require("@anchor-lang/core");

const RPC = process.env.RPC_URL || "https://api.devnet.solana.com";
const ROOT = path.join(__dirname, "..");
const idl = JSON.parse(fs.readFileSync(path.join(ROOT, "target/idl/strike.json"), "utf8"));
const keeper = anchor.web3
  ? anchor.web3.Keypair
  : require("@solana/web3.js").Keypair;

(async () => {
  const conn = new Connection(RPC, "confirmed");
  const provider = new anchor.AnchorProvider(conn, new anchor.Wallet(anchor.web3.Keypair.generate()), {});
  const program = new anchor.Program(idl, provider);

  const cfg = await program.account.config.fetch(program.programId && anchor.web3.PublicKey.findProgramAddressSync([Buffer.from("config")], program.programId)[0]);
  console.log(
    `config: keeper=${cfg.keeper.toBase58().slice(0, 8)} bucket=${cfg.bucketSecs}s x${cfg.bucketCount} min=${cfg.minFilled} conf=${cfg.maxConfBps}bps grace=${cfg.settleGraceSecs}s fallback=${cfg.fallbackDelaySecs}s paused=${cfg.paused}`,
  );

  const all = await program.account.strikeMarket.all();
  console.log(`markets: ${all.length}\n`);
  const now = Math.floor(Date.now() / 1000);
  const rows = all
    .map(({ publicKey, account: m }) => ({
      name: Buffer.from(m.feedId).toString("hex").slice(0, 6),
      strike: (Number(m.strikePrice.toString()) * 10 ** m.strikeExpo).toFixed(2),
      dir: m.direction === 0 ? "<" : ">",
      end: new Date(Number(m.tradingEndTs.toString()) * 1000).toISOString().slice(0, 16),
      status: ["open", "settled", "fallback"][m.status],
      filled: popcount(BigInt(m.filledMask.toString()), m.bucketCount),
      min: m.minFilled,
      side: m.winningSide === 1 ? "YES" : m.winningSide === 2 ? "NO" : "-",
      median: m.settlePrice.toString() !== "0" ? (Number(m.settlePrice.toString()) * 10 ** m.strikeExpo).toFixed(4) : "-",
      left: Number(m.tradingEndTs.toString()) > now ? `${Math.round((Number(m.tradingEndTs.toString()) - now) / 60)}m` : m.status === 0 ? "window" : "",
      pm: m.pmMarket.toBase58(),
      sm: publicKey.toBase58(),
    }))
    .sort((a, b) => (a.end < b.end ? 1 : -1));
  console.table(rows.map(({ pm, sm, ...r }) => r));
  for (const r of rows.slice(0, 12)) {
    console.log(`${r.dir}${r.strike} ${r.end}  ${r.status}  sm=${r.sm}  pm=${r.pm}`);
  }
  if (process.argv.includes("--links")) {
    for (const r of rows) {
      console.log(`https://solscan.io/account/${r.sm}?cluster=devnet`);
      console.log(`https://solscan.io/account/${r.pm}?cluster=devnet`);
    }
  }
})().catch((e) => (console.error(e), process.exit(1)));

function popcount(mask, n) {
  let c = 0;
  for (let i = 0; i < n; i++) if ((mask >> BigInt(i)) & 1n) c++;
  return c;
}