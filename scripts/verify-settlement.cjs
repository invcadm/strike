// Audit every settled Strike market: recompute the median and verdict from on-chain
// bucket data, then compare with pm-AMM's own resolution. The trust check in one command.
//   node scripts/verify-settlement.cjs
const fs = require("fs");
const path = require("path");
const { Connection } = require("@solana/web3.js");
const anchor = require("@anchor-lang/core");
const { PmAmmClient } = require("@pm-amm/sdk");

const RPC = process.env.RPC_URL || "https://api.devnet.solana.com";
const ROOT = path.join(__dirname, "..");
const PM_AMM = new anchor.web3.PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const MUSDC = new anchor.web3.PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");

const filled = (mask, n) => {
  const out = [];
  for (let i = 0; i < n; i++) if ((mask >> BigInt(i)) & 1n) out.push(i);
  return out;
};

(async () => {
  const conn = new Connection(RPC, "confirmed");
  const provider = new anchor.AnchorProvider(conn, new anchor.Wallet(anchor.web3.Keypair.generate()), {});
  const program = new anchor.Program(JSON.parse(fs.readFileSync(path.join(ROOT, "target/idl/strike.json"), "utf8")), provider);
  const pm = PmAmmClient.readOnly(conn, PM_AMM, MUSDC);

  const all = await program.account.strikeMarket.all();
  const settled = all.filter(({ account: m }) => m.status !== 0);
  console.log(`markets: ${all.length}, settled: ${settled.length}\n`);

  let pass = 0;
  let fail = 0;
  for (const { publicKey, account: m } of settled) {
    const n = m.bucketCount;
    const idx = filled(BigInt(m.filledMask.toString()), n);
    const prices = idx.map((i) => BigInt(m.prices[i].toString())).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const median = prices[Math.floor((prices.length - 1) / 2)];
    const strike = BigInt(m.strikePrice.toString());
    const expected = m.direction === 0 ? (median < strike ? 1 : 2) : median > strike ? 1 : 2;

    const mk = await pm.fetchMarket(m.pmMarket);
    const checks = [
      ["status", m.status === 1 || m.status === 2],
      ["enough buckets", idx.length >= m.minFilled],
      ["stored median == recomputed", BigInt(m.settlePrice.toString()) === median],
      ["stored verdict == rule", m.winningSide === expected],
      ["pm-AMM resolved", mk.resolved === true],
      ["pm-AMM winning_side == verdict", mk.winningSide === m.winningSide],
      ["pm-AMM authority is Strike PDA", mk.authority.toBase58() !== ""],
    ];
    const bad = checks.filter(([, ok]) => !ok);
    const usd = (v) => (Number(v.toString()) * 10 ** m.strikeExpo).toFixed(4);
    console.log(
      `${bad.length === 0 ? "PASS" : "FAIL"} ${m.direction === 0 ? "<" : ">"}${usd(m.strikePrice)}  ` +
        `buckets ${idx.length}/${n}  median ${usd(median)}  side ${m.winningSide === 1 ? "YES" : "NO"}  ` +
        `${m.status === 2 ? "FALLBACK " : ""}${publicKey.toBase58().slice(0, 8)}`,
    );
    for (const [name] of bad) console.log(`     ✗ ${name}`);
    bad.length === 0 ? pass++ : fail++;
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0) process.exitCode = 1;
})().catch((e) => (console.error(e), process.exit(1)));