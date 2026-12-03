import { NextResponse } from "next/server";

/**
 * Same-origin Solana JSON-RPC proxy.
 *
 * The public mainnet RPC rejects requests that carry a browser `Origin` header
 * (403), and a keyed provider URL must never ship in `NEXT_PUBLIC_*`. This route
 * forwards the call server-side to `RPC_UPSTREAM_URL` (which may contain a key)
 * and applies a body cap plus a per-IP rate limit.
 *
 * Keep this a dumb forwarder: no client headers, no cookies, no caching.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UPSTREAM = process.env.RPC_UPSTREAM_URL ?? "https://api.mainnet-beta.solana.com";
const MAX_BODY = 64 * 1024;
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 300;
const hits = new Map<string, { count: number; resetAt: number }>();

function limited(ip: string): boolean {
  const now = Date.now();
  if (hits.size > 10_000) {
    for (const [key, rec] of hits) if (now >= rec.resetAt) hits.delete(key);
    if (hits.size > 10_000) hits.clear();
  }
  const rec = hits.get(ip);
  if (!rec || now >= rec.resetAt) {
    hits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  rec.count += 1;
  return rec.count > MAX_PER_WINDOW;
}

function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd ? fwd.split(",")[0] : req.headers.get("x-real-ip")) ?? "unknown";
}

const DENY = new Set(["requestAirdrop", "setLogFilter", "validatorExit"]);

export async function POST(req: Request) {
  if (limited(clientIp(req))) {
    return NextResponse.json({ error: "rate limited" }, { status: 429 });
  }

  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY) {
    return NextResponse.json({ error: "payload too large" }, { status: 413 });
  }

  const text = await req.text();
  if (text.length > MAX_BODY) {
    return NextResponse.json({ error: "payload too large" }, { status: 413 });
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: "expected a single JSON-RPC request" }, { status: 400 });
  }
  const method = (body as { method?: unknown }).method;
  if (typeof method !== "string" || DENY.has(method)) {
    return NextResponse.json({ error: "method not allowed" }, { status: 403 });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const upstream = await fetch(UPSTREAM, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: text,
      signal: controller.signal,
      cache: "no-store",
    });
    const out = await upstream.text();
    return new NextResponse(out, {
      status: upstream.status,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  } catch {
    return NextResponse.json({ error: "rpc upstream unavailable" }, { status: 502 });
  } finally {
    clearTimeout(timer);
  }
}
