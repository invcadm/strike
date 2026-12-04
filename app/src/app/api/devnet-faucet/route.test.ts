import { afterEach, describe, expect, it, vi } from "vitest";
import { Keypair } from "@solana/web3.js";
import { POST } from "./route";

const req = (body: unknown) =>
  new Request("http://localhost/api/devnet-faucet", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

afterEach(() => vi.unstubAllGlobals());

describe("devnet faucet proxy", () => {
  it("rejects an invalid wallet", async () => {
    expect((await POST(req({ wallet: "not-a-wallet" }))).status).toBe(400);
  });

  it("forwards a valid wallet to the public faucet", async () => {
    const wallet = Keypair.generate().publicKey.toBase58();
    const fetcher = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, amount: 1000, signature: "sig" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetcher);
    const res = await POST(req({ wallet }));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ ok: true, amount: 1000 });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
