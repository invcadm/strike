const test = require("node:test");
const assert = require("node:assert/strict");
const { Keypair } = require("@solana/web3.js");
const { checkSettlement } = require("./verify-settlement.cjs");

const authority = Keypair.generate().publicKey;
const base = () => ({
  status: 1,
  direction: 0,
  bucketCount: 5,
  bucketSecs: 120,
  minFilled: 4,
  settleGraceSecs: 60,
  fallbackDelaySecs: 3600,
  obsStartTs: 1_000_000n,
  settledAt: 1_000_660n,
  filledMask: 0n,
  prices: Array(60).fill(0n),
  publishTimes: Array(60).fill(0n),
  strikePrice: 105n,
  settlePrice: 100n,
  winningSide: 1,
});
const pm = (over = {}) => ({ resolved: true, winningSide: 1, authority, ...over });

test("valid lower-median settlement passes", () => {
  const m = base();
  for (const [i, price] of [90n, 120n, 100n, 110n].entries()) {
    m.filledMask |= 1n << BigInt(i);
    m.prices[i] = price;
    m.publishTimes[i] = 1_000_000n + BigInt(i * 120 + 1);
  }
  assert.deepEqual(checkSettlement(m, pm(), authority).bad, []);
});

test("zero-bucket fallback passes without median or crash", () => {
  const m = {
    ...base(),
    status: 2,
    settledAt: 1_004_200n,
    settlePrice: 0n,
    winningSide: 2,
  };
  const result = checkSettlement(m, pm({ winningSide: 2 }), authority);
  assert.equal(result.median, undefined);
  assert.deepEqual(result.bad, []);
});

test("fallback with enough buckets fails", () => {
  const m = { ...base(), status: 2, settledAt: 1_004_200n, settlePrice: 0n, winningSide: 2, filledMask: 15n };
  for (let i = 0; i < 4; i++) m.publishTimes[i] = 1_000_000n + BigInt(i * 120 + 1);
  assert.ok(checkSettlement(m, pm({ winningSide: 2 }), authority).bad.includes("fallback has insufficient buckets"));
});

test("wrong pm-AMM authority fails", () => {
  const m = { ...base(), status: 2, settledAt: 1_004_200n, settlePrice: 0n, winningSide: 2 };
  const result = checkSettlement(m, pm({ winningSide: 2, authority: Keypair.generate().publicKey }), authority);
  assert.ok(result.bad.includes("pm-AMM authority is Strike PDA"));
});
