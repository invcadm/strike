import { afterEach, describe, expect, it, vi } from "vitest";
import { GENESIS_HASH_FOR } from "@strike/sdk";
import { GET, POST } from "./route";

const request = () =>
  new Request("http://localhost/api/rpc", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLatestBlockhash", params: [] }),
  });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("RPC cluster verification", () => {
  it("refuses missing explicit server configuration", async () => {
    vi.stubEnv("STRIKE_CLUSTER", "");
    vi.stubEnv("NEXT_PUBLIC_SOLANA_CLUSTER", "");
    vi.stubEnv("RPC_UPSTREAM_URL", "");
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const res = await POST(request());
    expect(res.status).toBe(500);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("does not forward a transaction request after genesis mismatch", async () => {
    vi.stubEnv("STRIKE_CLUSTER", "devnet");
    vi.stubEnv("RPC_UPSTREAM_URL", "https://mismatch.invalid");
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ result: GENESIS_HASH_FOR["mainnet-beta"] }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);
    const res = await POST(request());
    expect(res.status).toBe(502);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("rejects cross-origin callers before touching upstream", async () => {
    vi.stubEnv("STRIKE_CLUSTER", "devnet");
    vi.stubEnv("RPC_UPSTREAM_URL", "https://cross-origin.invalid");
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const req = request();
    const res = await POST(new Request(req.url, { method: "POST", headers: { ...Object.fromEntries(req.headers), origin: "https://evil.example" }, body: await req.text() }));
    expect(res.status).toBe(403);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("accepts the public HTTPS origin through Railway's forwarded host", async () => {
    vi.stubEnv("STRIKE_CLUSTER", "devnet");
    vi.stubEnv("RPC_UPSTREAM_URL", "https://forwarded.invalid");
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: GENESIS_HASH_FOR.devnet }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "ok" }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);
    const req = await POST(
      new Request("http://internal:3000/api/rpc", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://public.example",
          "x-forwarded-host": "public.example",
          "sec-fetch-site": "same-origin",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getLatestBlockhash", params: [] }),
      }),
    );
    expect(req.status).toBe(200);
  });

  it("coalesces and briefly caches Strike account scans", async () => {
    vi.stubEnv("STRIKE_CLUSTER", "devnet");
    vi.stubEnv("RPC_UPSTREAM_URL", "https://cache.invalid");
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: GENESIS_HASH_FOR.devnet }), { status: 200 }))
      .mockResolvedValue(new Response(JSON.stringify({ jsonrpc: "2.0", id: 3, result: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);
    const body = JSON.stringify({
      jsonrpc: "2.0",
      id: 3,
      method: "getProgramAccounts",
      params: ["7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC"],
    });
    const call = () =>
      POST(
        new Request("http://localhost/api/rpc", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body,
        }),
      );
    expect((await call()).status).toBe(200);
    expect((await call()).status).toBe(200);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("reports health only after upstream genesis verification", async () => {
    vi.stubEnv("STRIKE_CLUSTER", "devnet");
    vi.stubEnv("RPC_UPSTREAM_URL", "https://health.invalid");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ result: GENESIS_HASH_FOR.devnet }), { status: 200 })));
    const res = await GET();
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ status: "ok", cluster: "devnet" });
  });

  it("reports degraded health when a configured shared limiter is incomplete", async () => {
    vi.stubEnv("STRIKE_CLUSTER", "devnet");
    vi.stubEnv("RPC_UPSTREAM_URL", "https://degraded.invalid");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.invalid");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ result: GENESIS_HASH_FOR.devnet }), { status: 200 })));
    const res = await GET();
    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({ status: "rate-limiter-unavailable" });
  });

  it("verifies genesis once, then forwards the RPC request", async () => {
    vi.stubEnv("STRIKE_CLUSTER", "devnet");
    vi.stubEnv("RPC_UPSTREAM_URL", "https://valid.invalid");
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: GENESIS_HASH_FOR.devnet }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { blockhash: "ok" } }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);
    const res = await POST(request());
    expect(res.status).toBe(200);
    expect(res.headers.get("x-strike-cluster")).toBe("devnet");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
