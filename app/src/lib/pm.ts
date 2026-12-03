import { Connection, PublicKey } from "@solana/web3.js";
import { type MarketAccount, PmAmmClient, decodeName } from "@pm-amm/sdk";
import { i80f48ToNumber } from "@pm-amm/sdk/math";
import { COLLATERAL_MINT, PM_AMM_PROGRAM_ID } from "./config";

const readOnlyClients = new WeakMap<Connection, PmAmmClient>();

export function readOnlyClient(connection: Connection): PmAmmClient {
  let c = readOnlyClients.get(connection);
  if (!c) {
    c = PmAmmClient.readOnly(connection, PM_AMM_PROGRAM_ID, COLLATERAL_MINT);
    readOnlyClients.set(connection, c);
  }
  return c;
}

/** The subset of a pm-AMM market the UI needs, as plain numbers. */
export interface PmMarketState {
  address: PublicKey;
  name: string;
  authority: PublicKey;
  yesMint: PublicKey;
  noMint: PublicKey;
  vault: PublicKey;
  startTs: number;
  endTs: number;
  lastAccrualTs: number;
  lZero: number;
  reserveYes: number;
  reserveNo: number;
  resolved: boolean;
  /** 0 unresolved, 1 YES, 2 NO */
  winningSide: number;
  fetchedAt: number;
}

export function toPmState(address: PublicKey, m: MarketAccount, fetchedAt = Date.now()): PmMarketState {
  return {
    address,
    name: decodeName(m.name),
    authority: m.authority,
    yesMint: m.yesMint,
    noMint: m.noMint,
    vault: m.vault,
    startTs: m.startTs.toNumber(),
    endTs: m.endTs.toNumber(),
    lastAccrualTs: m.lastAccrualTs.toNumber(),
    lZero: i80f48ToNumber(m.lZero),
    reserveYes: i80f48ToNumber(m.reserveYes),
    reserveNo: i80f48ToNumber(m.reserveNo),
    resolved: m.resolved,
    winningSide: m.winningSide,
    fetchedAt,
  };
}

export async function fetchPmMarkets(
  connection: Connection,
  keys: PublicKey[],
): Promise<Map<string, PmMarketState>> {
  const client = readOnlyClient(connection);
  const out = new Map<string, PmMarketState>();
  const now = Date.now();
  for (let i = 0; i < keys.length; i += 100) {
    const chunk = keys.slice(i, i + 100);
    const accts = (await client.program.account.market.fetchMultiple(chunk)) as (MarketAccount | null)[];
    accts.forEach((a, j) => {
      if (a) out.set(chunk[j].toBase58(), toPmState(chunk[j], a, now));
    });
  }
  return out;
}

export async function fetchPmMarket(connection: Connection, key: PublicKey): Promise<PmMarketState | null> {
  const m = await readOnlyClient(connection).fetchMarket(key);
  return m ? toPmState(key, m) : null;
}
