// Metrics snapshot from on-chain state (no indexer needed).
//   node scripts/metrics.cjs [--md]
const fs = require("fs");
const path = require("path");
const { Connection, PublicKey } = require("@solana/web3.js");
const anchor = require("@anchor-lang/core");
const spl = require("@solana/spl-token");
const { PmAmmClient } = require("@pm-amm/sdk");

const RPC = process.env.RPC_URL || "https://api.devnet.solana.com";
const ROOT = path.join(__dirname, "..");
const PM_AMM = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const MUSDC = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");

async function holders(conn, mint) {
  try {
    const res = await conn.getProgramAccounts(TOKEN_PROGRAM, {
      filters: [{ dataSize: 165 }, { memcmp: { offset: 0, bytes: mint.toBase58() } }],
      dataSlice: { offset: 64, length: 8 }, // amount (u64 LE)
    });
    // Only accounts that actually hold a balance count as holders.
    return res.filter((a) => a.account.data.readBigUInt64LE(0) > 0n).length;
  } catch {
    return null; // rate limited
  }
}

async function supply(conn, mint) {
  try {
    return Number((await conn.getTokenSupply(mint)).value.uiAmount ?? 0);
  } catch {
    return 0;
  }
}

(async () => {
  const conn = new Connection(RPC, "confirmed");
  const provider = new anchor.AnchorProvider(conn, new anchor.Wallet(anchor.web3.Keypair.generate()), {});
  const program = new anchor.Program(JSON.parse(fs.readFileSync(path.join(ROOT, "idl", "strike.json"), "utf8")), provider);
  const pm = PmAmmClient.readOnly(conn, PM_AMM, MUSDC);

  const all = await program.account.strikeMarket.all();
  const settled = all.filter(({ account: m }) => m.status === 1);
  const fallback = all.filter(({ account: m }) => m.status === 2);
  const open = all.filter(({ account: m }) => m.status === 0);

  const popcount = (mask, n) => {
    let c = 0;
    for (let i = 0; i < n; i++) if ((BigInt(mask.toString()) >> BigInt(i)) & 1n) c++;
    return c;
  };

  let seeded = 0;
  let yesSupply = 0;
  let noSupply = 0;
  let uniqYes = 0;
  let uniqNo = 0;
  const rows = [];
  for (const { publicKey, account: m } of all) {
    const mk = await pm.fetchMarket(m.pmMarket).catch(() => null);
    const vault = mk ? await conn.getTokenAccountBalance(mk.vault).then((b) => Number(b.value.uiAmount ?? 0)).catch(() => 0) : 0;
    const yes = mk ? await supply(conn, mk.yesMint) : 0;
    const no = mk ? await supply(conn, mk.noMint) : 0;
    const hy = mk ? await holders(conn, mk.yesMint) : null;
    const hn = mk ? await holders(conn, mk.noMint) : null;
    seeded += vault;
    yesSupply += yes;
    noSupply += no;
    uniqYes += hy ?? 0;
    uniqNo += hn ?? 0;
    rows.push({
      strike: `${m.direction === 0 ? "<" : ">"}${(Number(m.strikePrice.toString()) * 10 ** m.strikeExpo).toFixed(2)}`,
      status: ["open", "settled", "fallback"][m.status],
      buckets: `${popcount(m.filledMask, m.bucketCount)}/${m.bucketCount}`,
      vaultMusdc: vault.toFixed(2),
      yesHolders: hy ?? "?",
      noHolders: hn ?? "?",
    });
  }

  const authority = PublicKey.findProgramAddressSync([Buffer.from("authority")], program.programId)[0];
  const feeAta = spl.getAssociatedTokenAddressSync(MUSDC, authority, true);
  const fees = await conn
    .getTokenAccountBalance(feeAta)
    .then((b) => Number(b.value.uiAmount ?? 0))
    .catch(() => null);

  const summary = {
    marketsTotal: all.length,
    marketsOpen: open.length,
    marketsSettled: settled.length,
    marketsFallback: fallback.length,
    liquidityMusdc: Number(seeded.toFixed(2)),
    yesSupply: Number(yesSupply.toFixed(2)),
    noSupply: Number(noSupply.toFixed(2)),
    tokenAccountsYes: uniqYes,
    tokenAccountsNo: uniqNo,
    creatorFeesMusdc: fees,
  };

  if (process.argv.includes("--md")) {
    console.log(`| metric | value |`);
    console.log(`|---|---|`);
    for (const [k, v] of Object.entries(summary)) console.log(`| ${k} | ${v ?? "n/a"} |`);
    console.log(`\n| market | status | buckets | vault (mUSDC) | YES holders | NO holders |`);
    console.log(`|---|---|---|---|---|---|`);
    for (const r of rows) console.log(`| ${r.strike} | ${r.status} | ${r.buckets} | ${r.vaultMusdc} | ${r.yesHolders} | ${r.noHolders} |`);
  } else {
    console.log(JSON.stringify(summary, null, 2));
    console.table(rows);
  }
})().catch((e) => (console.error(e), process.exit(1)));