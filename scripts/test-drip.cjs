// End-to-end check of the app's devnet SOL drip with a brand-new burner.
//   node scripts/test-drip.cjs [appUrl]
const fs = require("fs");
const path = require("path");
const { Connection, Keypair, LAMPORTS_PER_SOL } = require("@solana/web3.js");

const APP = process.argv[2] || "https://hackathon-production-c05175ae.up.railway.app";
const FILE = path.join(__dirname, "..", "keys", "test-burner.json");
const conn = new Connection("https://api.devnet.solana.com", "confirmed");

const load = () =>
  fs.existsSync(FILE)
    ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(FILE, "utf8"))))
    : (() => {
        const kp = Keypair.generate();
        fs.writeFileSync(FILE, JSON.stringify(Array.from(kp.secretKey)));
        return kp;
      })();

async function post(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

(async () => {
  const kp = load();
  const wallet = kp.publicKey.toBase58();
  console.log("burner", wallet);

  const before = (await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL;
  console.log("SOL before", before);
  if (before > 0.008) {
    console.log("wallet already funded; delete keys/test-burner.json to retest");
    return;
  }

  const meta = await (await fetch(`${APP}/api/drip`)).json();
  console.log("drip config", JSON.stringify(meta));

  // Need mUSDC first: the drip refuses wallets that never touched the pm-AMM faucet.
  const fa = await post("https://pm-amm-devnet.vercel.app/api/faucet", { wallet, role: "player" });
  console.log("pm-AMM faucet", fa.status, JSON.stringify(fa.body).slice(0, 120));

  const first = await post(`${APP}/api/drip`, { wallet });
  console.log("drip #1", first.status, JSON.stringify(first.body));
  if (first.status !== 200 || !first.body.ok) process.exitCode = 1;

  await new Promise((r) => setTimeout(r, 4000));
  const after = (await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL;
  console.log("SOL after", after);
  console.log(after > before ? "PASS: burner can now pay fees" : "FAIL: no SOL arrived");

  const second = await post(`${APP}/api/drip`, { wallet });
  console.log("drip #2 (should be refused)", second.status, JSON.stringify(second.body).slice(0, 160));
})().catch((e) => (console.error(e), process.exit(1)));