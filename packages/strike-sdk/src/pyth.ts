import { PublicKey } from "@solana/web3.js";
import { bytesToHex } from "./pda";

export const PRICE_UPDATE_V2_DISCRIMINATOR = [34, 241, 35, 99, 157, 126, 244, 205];

export interface PriceUpdateV2 {
  writeAuthority: PublicKey;
  fullyVerified: boolean;
  feedId: string;
  price: bigint;
  conf: bigint;
  exponent: number;
  publishTime: number;
  prevPublishTime: number;
  postedSlot: bigint;
}

/** Decode a Pyth `PriceUpdateV2` account (same layout the Strike program parses). */
export function decodePriceUpdateV2(data: Uint8Array): PriceUpdateV2 {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let i = 0; i < 8; i++) {
    if (data[i] !== PRICE_UPDATE_V2_DISCRIMINATOR[i]) throw new Error("not a PriceUpdateV2 account");
  }
  let o = 8;
  const writeAuthority = new PublicKey(data.subarray(o, o + 32));
  o += 32;
  const tag = data[o++];
  if (tag === 0) o += 1;
  const feedId = bytesToHex(data.subarray(o, o + 32));
  o += 32;
  const price = dv.getBigInt64(o, true);
  o += 8;
  const conf = dv.getBigUint64(o, true);
  o += 8;
  const exponent = dv.getInt32(o, true);
  o += 4;
  const publishTime = Number(dv.getBigInt64(o, true));
  o += 8;
  const prevPublishTime = Number(dv.getBigInt64(o, true));
  o += 8 + 16;
  const postedSlot = dv.getBigUint64(o, true);
  return {
    writeAuthority,
    fullyVerified: tag === 1,
    feedId,
    price,
    conf,
    exponent,
    publishTime,
    prevPublishTime,
    postedSlot,
  };
}
