import { Connection } from "@solana/web3.js";
import { ASSETS, type Asset, decodePriceUpdateV2, pythFeedAccount } from "@strike/sdk";

export interface LivePrice {
  asset: Asset;
  price: number;
  conf: number;
  publishTime: number;
  account: string;
}

/** Read the Pyth push-feed account on devnet (updates every ~77s). Never calls Hermes. */
export async function fetchPythPrice(connection: Connection, asset: Asset): Promise<LivePrice> {
  const account = pythFeedAccount(ASSETS[asset].feedId);
  const info = await connection.getAccountInfo(account);
  if (!info) throw new Error(`Pyth feed account ${account.toBase58()} not found`);
  const u = decodePriceUpdateV2(info.data);
  const scale = 10 ** u.exponent;
  return {
    asset,
    price: Number(u.price) * scale,
    conf: Number(u.conf) * scale,
    publishTime: u.publishTime,
    account: account.toBase58(),
  };
}
