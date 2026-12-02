import { describe, expect, it } from "vitest";
import { mintSupply, tokenAmount } from "./activity";

describe("account data parsers", () => {
  it("reads a token account amount at offset 64", () => {
    const d = Buffer.alloc(165);
    d.writeBigUInt64LE(809_800_000n, 64);
    expect(tokenAmount(d)).toBe(809_800_000n);
  });

  it("reads a mint supply at offset 36", () => {
    const d = Buffer.alloc(82);
    d.writeUInt32LE(1, 0); // Some(mintAuthority)
    d.writeBigUInt64LE(88_761_479n, 36);
    expect(mintSupply(d)).toBe(88_761_479n);
  });
});