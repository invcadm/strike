import { describe, expect, it } from "vitest";
import { STRIKE_PROGRAM_ID } from "./config";
import { parseRpcRequest } from "./rpc-policy";

const rpc = (method: string, params: unknown[] = []) => ({ jsonrpc: "2.0", id: 1, method, params });

describe("RPC proxy policy", () => {
  it("allows required reads and signed transaction submission", () => {
    expect("request" in parseRpcRequest(rpc("getLatestBlockhash"))).toBe(true);
    expect("request" in parseRpcRequest(rpc("sendTransaction", ["AQID"]))).toBe(true);
    expect("request" in parseRpcRequest(rpc("getProgramAccounts", [STRIKE_PROGRAM_ID.toBase58()]))).toBe(true);
  });

  it("rejects unknown methods and batches", () => {
    expect(parseRpcRequest(rpc("getClusterNodes"))).toMatchObject({ status: 403 });
    expect(parseRpcRequest([])).toMatchObject({ status: 400 });
  });

  it("limits expensive account scans", () => {
    expect(parseRpcRequest(rpc("getProgramAccounts", ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"]))).toMatchObject({
      status: 403,
    });
    expect(
      parseRpcRequest(rpc("getMultipleAccounts", [Array.from({ length: 101 }, () => STRIKE_PROGRAM_ID.toBase58())])),
    ).toMatchObject({ status: 400 });
  });
});
