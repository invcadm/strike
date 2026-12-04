import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { IS_MAINNET } from "@/lib/config";

/** Devnet-only convenience proxy to the public pm-AMM test-USDC faucet. No keys. */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FAUCET = "https://pm-amm-devnet.vercel.app/api/faucet";
const WINDOW_MS = 10 * 60_000;
const hits = new Map<string, number>();

function clientIp(req: Request): string {
  return (
    req.headers.get("x-real-ip") ??
    req.headers.get("cf-connecting-ip") ??
    req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ??
    "unknown"
  );
}

export async function POST(req: Request) {
  if (IS_MAINNET) return NextResponse.json({ error: "not found" }, { status: 404 });

  let body: { wallet?: unknown };
  try {
    body = (await req.json()) as { wallet?: unknown };
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  if (typeof body.wallet !== "string") return NextResponse.json({ error: "missing wallet" }, { status: 400 });
  try {
    new PublicKey(body.wallet);
  } catch {
    return NextResponse.json({ error: "invalid wallet" }, { status: 400 });
  }

  const key = `${clientIp(req)}:${body.wallet}`;
  const now = Date.now();
  if (hits.size > 5_000) {
    for (const [k, expires] of hits) if (now >= expires) hits.delete(k);
    if (hits.size > 5_000) hits.clear();
  }
  const until = hits.get(key);
  if (until && now < until) return NextResponse.json({ error: "faucet cooldown" }, { status: 429 });

  try {
    const res = await fetch(FAUCET, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ wallet: body.wallet, role: "player" }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
    const data = (await res.json()) as { ok?: boolean; amount?: number; signature?: string; error?: string };
    if (!res.ok || !data.ok) {
      return NextResponse.json({ error: data.error ?? `faucet HTTP ${res.status}` }, { status: 502 });
    }
    hits.set(key, now + WINDOW_MS);
    return NextResponse.json({ ok: true, amount: data.amount ?? 0, signature: data.signature });
  } catch {
    return NextResponse.json({ error: "faucet unavailable" }, { status: 502 });
  }
}
