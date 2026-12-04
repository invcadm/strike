// Dump the real bucket data of one settled market, for the video's proof scene.
//   node video/tools/dump-buckets.cjs [pmMarket]
const fs = require("fs");
const path = require("path");
const { Connection, PublicKey } = require("@solana/web3.js");
const anchor = require("@anchor-lang/core");

const RPC = process.env.RPC_URL || "https://api.devnet.solana.com";
const ROOT = path.join(__dirname, "..");
const PM = process.argv[2] || "FznLZmpHLMwcpqQtmRj9aYNXKdupd4AXugdRvbv2ZLpk";

(async () => {
  const conn = new Connection(RPC, "confirmed");
  const provider = new anchor.AnchorProvider(conn, new anchor.Wallet(anchor.web3.Keypair.generate()), {});
  const program = new anchor.Program(JSON.parse(fs.readFileSync(path.join(ROOT, "target/idl/strike.json"), "utf8")), provider);
  const all = await program.account.strikeMarket.all();
  const hit = all.find(({ account: m }) => m.pmMarket.toBase58() === PM);
  if (!hit) throw new Error(`no strike market for ${PM}`);
  const m = hit.account;
  const expo = m.strikeExpo;
  const usd = (v) => Number(v.toString()) * 10 ** expo;
  const n = m.bucketCount;
  const rows = [];
  for (let i = 0; i < n; i++) {
    const on = (BigInt(m.filledMask.toString()) >> BigInt(i)) & 1n;
    const start = Number(m.obsStartTs.toString()) + i * m.bucketSecs;
    rows.push({
      i,
      filled: !!on,
      price: on ? +usd(m.prices[i]).toFixed(4) : null,
      offset: on ? Number(m.publishTimes[i].toString()) - start : null,
    });
  }
  const filled = rows.filter((r) => r.filled).map((r) => r.price).sort((a, b) => a - b);
  const median = filled[Math.floor((filled.length - 1) / 2)];
  console.log(
    JSON.stringify(
      {
        market: hit.publicKey.toBase58(),
        name: m.pmMarket.toBase58(),
        strike: +usd(m.strikePrice).toFixed(2),
        direction: m.direction === 0 ? "<" : ">",
        buckets: n,
        bucketSecs: m.bucketSecs,
        filled: filled.length,
        minFilled: m.minFilled,
        median,
        verdict: m.winningSide === 1 ? "YES" : "NO",
        rows,
      },
      null,
      2,
    ),
  );
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
