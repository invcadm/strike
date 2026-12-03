// Audit every settled Strike market: validate bucket data, settlement timing,
// verdict and pm-AMM resolution. Normal and admin-fallback paths differ by design.
//   node scripts/verify-settlement.cjs
const fs = require("fs");
const path = require("path");
const { Connection, PublicKey } = require("@solana/web3.js");
const anchor = require("@anchor-lang/core");
const { PmAmmClient } = require("@pm-amm/sdk");

const RPC = process.env.RPC_URL || "https://api.devnet.solana.com";
const ROOT = path.join(__dirname, "..");
const PM_AMM = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const MAINNET_USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const DEVNET_MUSDC = "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ";
const CLUSTER = process.env.STRIKE_CLUSTER || (/mainnet/i.test(RPC) ? "mainnet-beta" : "devnet");
const COLLATERAL = new PublicKey(process.env.COLLATERAL_MINT || (CLUSTER === "mainnet-beta" ? MAINNET_USDC : DEVNET_MUSDC));

const big = (v) => BigInt(v.toString());
const filled = (mask, n) => {
  const out = [];
  for (let i = 0; i < n; i++) if ((mask >> BigInt(i)) & 1n) out.push(i);
  return out;
};
const side = (s) => (s === 1 ? "YES" : s === 2 ? "NO" : "?");

/** Pure checks, exported for node:test. Returns every failure instead of throwing on empty fallback buckets. */
function checkSettlement(m, mk, expectedAuthority) {
  const n = m.bucketCount;
  const idx = filled(big(m.filledMask), n);
  const prices = idx.map((i) => big(m.prices[i])).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const median = prices.length ? prices[Math.floor((prices.length - 1) / 2)] : undefined;
  const strike = big(m.strikePrice);
  const expected = median === undefined ? 0 : m.direction === 0 ? (median < strike ? 1 : 2) : median > strike ? 1 : 2;
  const windowEnd = Number(m.obsStartTs.toString()) + m.bucketSecs * n;
  const settledAt = Number(m.settledAt.toString());
  const checks = [
    ["valid settlement status", m.status === 1 || m.status === 2],
    ["valid winning side", m.winningSide === 1 || m.winningSide === 2],
    ["pm-AMM resolved", mk.resolved === true],
    ["pm-AMM winning_side == verdict", mk.winningSide === m.winningSide],
    ["pm-AMM authority is Strike PDA", mk.authority.equals(expectedAuthority)],
    [
      "all publish times inside their buckets",
      idx.every((i) => {
        const t = Number(m.publishTimes[i].toString());
        const start = Number(m.obsStartTs.toString()) + i * m.bucketSecs;
        return t >= start && t < start + m.bucketSecs;
      }),
    ],
  ];

  if (m.status === 1) {
    checks.push(
      ["enough buckets", idx.length >= m.minFilled],
      ["median exists", median !== undefined],
      ["stored median == recomputed", median !== undefined && big(m.settlePrice) === median],
      ["stored verdict == rule", m.winningSide === expected],
      ["settled after grace", settledAt >= windowEnd + m.settleGraceSecs],
    );
  } else if (m.status === 2) {
    checks.push(
      ["fallback has insufficient buckets", idx.length < m.minFilled],
      ["fallback has no oracle median", big(m.settlePrice) === 0n],
      ["fallback settled after delay", settledAt >= windowEnd + m.fallbackDelaySecs],
    );
  }

  return { bad: checks.filter(([, ok]) => !ok).map(([name]) => name), median, filled: idx.length };
}

async function main() {
  const conn = new Connection(RPC, "confirmed");
  const provider = new anchor.AnchorProvider(conn, new anchor.Wallet(anchor.web3.Keypair.generate()), {});
  const program = new anchor.Program(JSON.parse(fs.readFileSync(path.join(ROOT, "target/idl/strike.json"), "utf8")), provider);
  const pm = PmAmmClient.readOnly(conn, PM_AMM, COLLATERAL);
  const authority = PublicKey.findProgramAddressSync([Buffer.from("authority")], program.programId)[0];

  const all = await program.account.strikeMarket.all();
  const settled = all.filter(({ account: m }) => m.status !== 0);
  console.log(`cluster: ${CLUSTER}, markets: ${all.length}, settled: ${settled.length}\n`);

  let pass = 0;
  let fail = 0;
  for (const { publicKey, account: m } of settled) {
    const mk = await pm.fetchMarket(m.pmMarket);
    const result = checkSettlement(m, mk, authority);
    const usd = (v) => (Number(v.toString()) * 10 ** m.strikeExpo).toFixed(4);
    const median = result.median === undefined ? "—" : usd(result.median);
    console.log(
      `${result.bad.length === 0 ? "PASS" : "FAIL"} ${m.direction === 0 ? "<" : ">"}${usd(m.strikePrice)}  ` +
        `buckets ${result.filled}/${m.bucketCount}  median ${median}  side ${side(m.winningSide)}  ` +
        `${m.status === 2 ? "FALLBACK " : ""}${publicKey.toBase58().slice(0, 8)}`,
    );
    for (const name of result.bad) console.log(`     ✗ ${name}`);
    if (result.bad.length === 0) pass++;
    else fail++;
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

module.exports = { checkSettlement, filled };
