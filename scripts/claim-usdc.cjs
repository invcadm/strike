// Claim the pm-AMM devnet faucet for the keeper (1 claim/wallet/hour). Grows the
// mUSDC balance used to seed strikes. Safe to run on a schedule.
//   node scripts/claim-usdc.cjs
const fs = require("fs");
const path = require("path");
const { Connection, Keypair, LAMPORTS_PER_SOL } = require("@solana/web3.js");
const spl = require("@solana/spl-token");

const RPC = process.env.RPC_URL || "https://api.devnet.solana.com";
const MUSDC = "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ";
const FAUCET = "https://pm-amm-devnet.vercel.app/api/faucet";

(async () => {
  const kp = Keypair.fromSecretKey(
    Uint8Array.from(JSON.parse(fs.readFileSync(path.join(__dirname, "..", "keys", "keeper.json"), "utf8"))),
  );
  const wallet = kp.publicKey.toBase58();
  const conn = new Connection(RPC, "confirmed");
  const ata = spl.getAssociatedTokenAddressSync(new (require("@solana/web3.js").PublicKey)(MUSDC), kp.publicKey);

  const before = await conn.getTokenAccountBalance(ata).then((b) => b.value.uiAmount ?? 0).catch(() => 0);

  const res = await fetch(FAUCET, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet, role: "player" }),
    signal: AbortSignal.timeout(60_000),
  });
  const body = await res.json().catch(() => ({}));
  if (res.ok) await conn.confirmTransaction(body.signature, "confirmed").catch(() => undefined);

  const after = await conn.getTokenAccountBalance(ata).then((b) => b.value.uiAmount ?? 0).catch(() => 0);
  const sol = (await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL;
  console.log(
    `${new Date().toISOString()} faucet ${res.status} ${JSON.stringify(body).slice(0, 80)} | mUSDC ${before} -> ${after} | SOL ${sol.toFixed(4)}`,
  );
})().catch((e) => (console.error(e), process.exit(1)));