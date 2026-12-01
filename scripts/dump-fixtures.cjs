// Dump program binaries and accounts from devnet into tests/fixtures/ for local tests.
// Reads only (no SOL needed).
//   node scripts/dump-fixtures.cjs
const fs = require("fs");
const path = require("path");
const { Connection, PublicKey } = require("@solana/web3.js");

const RPC = process.env.RPC_URL || "https://api.devnet.solana.com";
const OUT = path.join(__dirname, "..", "tests", "fixtures");

const PROGRAMS = {
  pm_amm: "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y",
  mpl_token_metadata: "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s",
};

// Live Pyth push-feed accounts (compat receiver), used as realistic PriceUpdateV2 samples.
const ACCOUNTS = {
  pyth_sol_compat: "7AviUf9nL62mcxNbQGKm4nKDQnPjswo6c5MX4D57HmyE",
  pyth_sol_core: "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE",
};

const BPF_UPGRADEABLE = "BPFLoaderUpgradeab1e11111111111111111111111";
const PROGRAMDATA_HEADER = 45;

async function dumpProgram(conn, name, id) {
  const info = await conn.getAccountInfo(new PublicKey(id));
  if (!info) throw new Error(`${name}: program not found`);
  let elf;
  if (info.owner.toBase58() === BPF_UPGRADEABLE) {
    const programData = new PublicKey(info.data.subarray(4, 36));
    const pd = await conn.getAccountInfo(programData);
    elf = pd.data.subarray(PROGRAMDATA_HEADER);
  } else {
    elf = info.data;
  }
  const file = path.join(OUT, `${name}.so`);
  fs.writeFileSync(file, elf);
  console.log(`${name}: ${elf.length} bytes -> ${path.relative(process.cwd(), file)}`);
}

async function dumpAccount(conn, name, addr) {
  const info = await conn.getAccountInfo(new PublicKey(addr));
  if (!info) throw new Error(`${name}: account not found`);
  const json = {
    pubkey: addr,
    account: {
      lamports: info.lamports,
      data: [info.data.toString("base64"), "base64"],
      owner: info.owner.toBase58(),
      executable: info.executable,
      rentEpoch: 0,
      space: info.data.length,
    },
  };
  const file = path.join(OUT, `${name}.json`);
  fs.writeFileSync(file, JSON.stringify(json, null, 2));
  console.log(`${name}: ${info.data.length} bytes -> ${path.relative(process.cwd(), file)}`);
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const conn = new Connection(RPC, "confirmed");
  for (const [n, id] of Object.entries(PROGRAMS)) await dumpProgram(conn, n, id);
  for (const [n, a] of Object.entries(ACCOUNTS)) await dumpAccount(conn, n, a);
}

main().catch((e) => (console.error(e), process.exit(1)));
