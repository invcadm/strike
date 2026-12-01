// Spike A3 (part 1): are Pyth push-oracle price feed accounts updating on devnet?
// Decodes PriceUpdateV2 manually (layout from pyth-solana-receiver-sdk).
//
//   node spikes/a3-feeds.cjs [devnet|mainnet]
const { Connection, PublicKey } = require("@solana/web3.js");

const FEEDS = {
  SOL: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
  ETH: "ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace",
  BTC: "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43",
};
const PUSH_ORACLES = {
  core: new PublicKey("pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT"),
  compat: new PublicKey("pyt2F414BA6dPttK6RddPZUdHfapoBN24GL5wbrPCou"),
};

function feedAccount(programId, feedHex, shard = 0) {
  const s = Buffer.alloc(2);
  s.writeUInt16LE(shard);
  return PublicKey.findProgramAddressSync([s, Buffer.from(feedHex, "hex")], programId)[0];
}

function decodePriceUpdateV2(data) {
  let o = 8;
  const writeAuthority = new PublicKey(data.subarray(o, o + 32));
  o += 32;
  const tag = data[o++];
  let verification;
  if (tag === 0) verification = { partial: data[o++] };
  else verification = "full";
  const feedId = data.subarray(o, o + 32).toString("hex");
  o += 32;
  const price = data.readBigInt64LE(o); o += 8;
  const conf = data.readBigUInt64LE(o); o += 8;
  const exponent = data.readInt32LE(o); o += 4;
  const publishTime = Number(data.readBigInt64LE(o)); o += 8;
  const prevPublishTime = Number(data.readBigInt64LE(o)); o += 8;
  o += 16; // ema_price, ema_conf
  const postedSlot = data.readBigUInt64LE(o);
  return { writeAuthority, verification, feedId, price, conf, exponent, publishTime, prevPublishTime, postedSlot };
}

async function main() {
  const cluster = process.argv[2] || "devnet";
  const url = cluster === "mainnet" ? "https://api.mainnet-beta.solana.com" : "https://api.devnet.solana.com";
  const conn = new Connection(url, "confirmed");
  const now = Math.floor(Date.now() / 1000);
  for (const [kind, pid] of Object.entries(PUSH_ORACLES)) {
    for (const [sym, hex] of Object.entries(FEEDS)) {
      const addr = feedAccount(pid, hex);
      const info = await conn.getAccountInfo(addr);
      if (!info) {
        console.log(`${cluster} ${kind} ${sym} ${addr.toBase58()} MISSING`);
        continue;
      }
      const d = decodePriceUpdateV2(info.data);
      const px = Number(d.price) * 10 ** d.exponent;
      console.log(
        `${cluster} ${kind} ${sym} ${addr.toBase58()} owner=${info.owner.toBase58().slice(0, 6)} ` +
          `ver=${JSON.stringify(d.verification)} px=${px.toFixed(4)} conf=${(Number(d.conf) * 10 ** d.exponent).toFixed(4)} ` +
          `expo=${d.exponent} age=${now - d.publishTime}s gap=${d.publishTime - d.prevPublishTime}s`,
      );
    }
  }
}

module.exports = { decodePriceUpdateV2, feedAccount, FEEDS };
if (require.main === module) main().catch((e) => (console.error(e), process.exit(1)));
