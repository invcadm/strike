// Real-validator smoke against a LOCAL cluster (free SOL): config init, market create,
// and the pre-funded-PDA question Flagged by LiteSVM (Anchor 1.2 CreateAccountAllowPrefund).
//   node scripts/local-smoke.cjs [rpc]
const fs = require("fs");
const path = require("path");
const {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} = require("@solana/web3.js");
const anchor = require("@anchor-lang/core");
const spl = require("@solana/spl-token");
const { PmAmmClient } = require("@pm-amm/sdk");
const {
  StrikeIx,
  ASSETS,
  PM_AMM_PROGRAM_ID,
  strikeMarketPda,
  pmMarketPda,
} = require("../packages/strike-sdk/dist/index.js");

const RPC = process.argv[2] ?? "http://127.0.0.1:8899";
const ROOT = path.join(__dirname, "..");
const keeperKp = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(fs.readFileSync(path.join(ROOT, "keys", "keeper.json"), "utf8"))),
);

async function main() {
  const conn = new Connection(RPC, "confirmed");
  const provider = new anchor.AnchorProvider(conn, new anchor.Wallet(keeperKp), { commitment: "confirmed" });
  const program = new anchor.Program(JSON.parse(fs.readFileSync(path.join(ROOT, "target/idl/strike.json"), "utf8")), provider);
  const ix = new StrikeIx(program, anchor.BN);
  const pm = PmAmmClient.readOnly(conn, PM_AMM_PROGRAM_ID, spl.NATIVE_MINT);

  const send = async (label, ixs, signers = [keeperKp]) => {
    const tx = new Transaction().add(...ixs);
    tx.feePayer = keeperKp.publicKey;
    try {
      const sig = await sendAndConfirmTransaction(conn, tx, signers, { commitment: "confirmed" });
      console.log(`ok   ${label} ${sig.slice(0, 12)}...`);
      return { ok: true, sig };
    } catch (e) {
      const logs = (e.logs || []).filter((l) => /error|failed|Program log|insufficient|already/i.test(l)).slice(-6);
      const msg = String(e.message ?? e).split("\n")[0].slice(0, 160);
      console.log(`FAIL ${label}: ${msg}`);
      for (const l of logs) console.log(`      ${l}`);
      return { ok: false, err: msg };
    }
  };

  const mint = await spl.createMint(conn, keeperKp, keeperKp.publicKey, null, 6);
  console.log(`mint ${mint.toBase58()}`);

  const exists = await conn.getAccountInfo(ix.config);
  if (!exists) {
    await send("init_config", [
      await ix.initConfig(keeperKp.publicKey, {
        keeper: keeperKp.publicKey,
        collateralMint: mint,
        allowedFeeds: [ASSETS.SOL.feedId],
        bucketSecs: 120,
        bucketCount: 5,
        minFilled: 4,
        maxConfBps: 50,
        settleGraceSecs: 60,
        fallbackDelaySecs: 3600,
      }),
    ]);
  }

  const now = Math.floor(Date.now() / 1000);
  const mk = (id) => ({
    marketId: BigInt(id),
    feedId: ASSETS.SOL.feedId,
    strikeRaw: 7_000_000_000n,
    strikeExpo: -8,
    direction: 0,
    tradingEndTs: now + 900,
    initialPriceBps: 500,
    name: `STRIKE SOL<70.00 smoke ${id}`,
  });

  const authorityAta = spl.getAssociatedTokenAddressSync(mint, ix.authority, true);
  const ataAuthority = spl.createAssociatedTokenAccountIdempotentInstruction(
    keeperKp.publicKey,
    authorityAta,
    ix.authority,
    mint,
  );

  // A: fresh
  const a = mk(101);
  await send("create fresh", [
    SystemProgram.transfer({ fromPubkey: keeperKp.publicKey, toPubkey: ix.authority, lamports: 80_000_000 }),
    ataAuthority,
    await ix.createStrikeMarket(keeperKp.publicKey, mint, a),
  ]);

  // B: pre-fund the (predictable) StrikeMarket PDA, then create
  const b = mk(102);
  const pmB = pmMarketPda(b.marketId, PM_AMM_PROGRAM_ID);
  const smB = strikeMarketPda(pmB, program.programId);
  await send("pre-fund strike PDA", [
    SystemProgram.transfer({ fromPubkey: keeperKp.publicKey, toPubkey: smB, lamports: 1_000_000 }),
  ]);
  const r = await send("create pre-funded", [
    SystemProgram.transfer({ fromPubkey: keeperKp.publicKey, toPubkey: ix.authority, lamports: 80_000_000 }),
    await ix.createStrikeMarket(keeperKp.publicKey, mint, b),
  ]);
  console.log(r.ok ? "PRE-FUND: not a blocker (create succeeded)" : "PRE-FUND: blocked as expected -> needs keeper retry with new salt");

  const m = await program.account.strikeMarket.fetch(strikeMarketPda(pmMarketPda(a.marketId, PM_AMM_PROGRAM_ID), program.programId));
  console.log(`market A: strike=${m.strikePrice.toString()} expo=${m.strikeExpo} buckets=${m.bucketCount}x${m.bucketSecs}s status=${m.status}`);
  const pmA = await pm.fetchMarket(pmMarketPda(a.marketId, PM_AMM_PROGRAM_ID));
  console.log(`pm-AMM authority is Strike PDA: ${pmA.authority.equals(ix.authority)}`);
}
main().catch((e) => (console.error(e), process.exit(1)));