import { STRIKE_PROGRAM_ID } from "@/lib/config";

/** Read methods used by the app/wallet, plus the two signed transaction paths. */
export const ALLOWED_METHODS = new Set([
  "getAccountInfo",
  "getBalance",
  "getBlockHeight",
  "getBlockTime",
  "getEpochInfo",
  "getFeeForMessage",
  "getGenesisHash",
  "getHealth",
  "getLatestBlockhash",
  "getMinimumBalanceForRentExemption",
  "getMultipleAccounts",
  "getProgramAccounts",
  "getRecentPrioritizationFees",
  "getSignatureStatuses",
  "getSlot",
  "getTokenAccountBalance",
  "getTokenAccountsByOwner",
  "getTokenSupply",
  "getTransaction",
  "getVersion",
  "sendTransaction",
  "simulateTransaction",
]);

export const MAX_MULTIPLE_ACCOUNTS = 100;

export interface RpcRequest {
  jsonrpc?: unknown;
  id?: unknown;
  method: string;
  params?: unknown;
}

export function parseRpcRequest(value: unknown): { request: RpcRequest } | { error: string; status: number } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { error: "expected one JSON-RPC request", status: 400 };
  }
  const body = value as Record<string, unknown>;
  if (body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    return { error: "invalid JSON-RPC request", status: 400 };
  }
  if (body.params !== undefined && !Array.isArray(body.params)) {
    return { error: "params must be an array", status: 400 };
  }
  const method = body.method;
  if (!ALLOWED_METHODS.has(method)) return { error: "method not allowed", status: 403 };
  const params = (body.params ?? []) as unknown[];

  if (method === "getProgramAccounts") {
    if (params[0] !== STRIKE_PROGRAM_ID.toBase58()) {
      return { error: "getProgramAccounts is limited to the Strike program", status: 403 };
    }
  }
  if (method === "getMultipleAccounts" && (!Array.isArray(params[0]) || params[0].length > MAX_MULTIPLE_ACCOUNTS)) {
    return { error: `getMultipleAccounts accepts at most ${MAX_MULTIPLE_ACCOUNTS} addresses`, status: 400 };
  }
  if (method === "getSignatureStatuses" && (!Array.isArray(params[0]) || params[0].length > MAX_MULTIPLE_ACCOUNTS)) {
    return { error: `getSignatureStatuses accepts at most ${MAX_MULTIPLE_ACCOUNTS} signatures`, status: 400 };
  }
  if (method === "sendTransaction" && (typeof params[0] !== "string" || params[0].length > 2_000)) {
    return { error: "invalid signed transaction", status: 400 };
  }
  if (method === "simulateTransaction" && params[0] == null) {
    return { error: "missing transaction", status: 400 };
  }

  return { request: { ...body, method, params } };
}
