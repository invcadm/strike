import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  assertLedgerWritable,
  clearPendingSeed,
  creditSeed,
  readPendingSeeds,
  savePendingSeed,
  spentOnDay,
} from "../src/ledger";

const dirs: string[] = [];
const file = (name: string) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "strike-ledger-"));
  dirs.push(dir);
  return path.join(dir, name);
};
afterEach(() => {
  while (dirs.length) fs.rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe("durable keeper ledgers", () => {
  it("credits a seed once per market and day", () => {
    const spend = file("spend.json");
    const now = Date.UTC(2026, 11, 3, 12);
    creditSeed(spend, "market-A", "2026-12-03", 25, now);
    const total = creditSeed(spend, "market-A", "2026-12-03", 25, now);
    expect(total).toBe(25);
    expect(spentOnDay(spend, now)).toBe(25);
    creditSeed(spend, "market-B", "2026-12-03", 50, now);
    expect(spentOnDay(spend, now)).toBe(75);
    expect(spentOnDay(spend, Date.UTC(2026, 11, 4, 12))).toBe(0);
  });

  it("persists and clears pending seed receipts across restarts", () => {
    const pending = file("pending.json");
    const receipt = { signature: "sig", blockhash: "hash", lastValidBlockHeight: 42 };
    savePendingSeed(pending, "market-A", { receipt, day: "2026-12-03", amountUsdc: 25 });
    expect(readPendingSeeds(pending)["market-A"]).toEqual({ receipt, day: "2026-12-03", amountUsdc: 25 });
    clearPendingSeed(pending, "market-A");
    expect(readPendingSeeds(pending)).toEqual({});
  });

  it("creates a writable ledger file at startup", () => {
    const pending = file("pending.json");
    assertLedgerWritable(pending);
    expect(JSON.parse(fs.readFileSync(pending, "utf8"))).toEqual({});
  });

  it("fails closed on a corrupt ledger", () => {
    const pending = file("pending.json");
    fs.writeFileSync(pending, "{not-json");
    expect(() => readPendingSeeds(pending)).toThrow(/cannot read ledger/);
  });
});
