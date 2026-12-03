import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { GENESIS_HASH_FOR, type Cluster } from "@strike/sdk";
import Redis from "ioredis";
import { parseRpcRequest } from "@/lib/rpc-policy";

/**
 * Same-origin Solana JSON-RPC proxy.
 *
 * Upstream URL stays server-side. The proxy verifies genesis before forwarding,
 * allowlists methods, constrains expensive calls, caps request/response bytes and
 * applies local plus optional distributed rate limits.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 64 * 1024;
const MAX_RESPONSE = positiveInt(process.env.RPC_MAX_RESPONSE_BYTES, 2 * 1024 * 1024);
const MAX_CONCURRENT = positiveInt(process.env.RPC_MAX_CONCURRENT, 32);
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = positiveInt(process.env.RPC_RATE_LIMIT_PER_MINUTE, 300);
const hits = new Map<string, { count: number; resetAt: number }>();
const CACHE_TTL_MS = 10_000;
const CACHE_MAX = 100;
const cache = new Map<string, { expires: number; body: string }>();
const cacheInflight = new Map<string, Promise<{ body: string; status: number } | null>>();
let active = 0;
let verification: { key: string; promise: Promise<void> } | null = null;
let redis: Redis | null = null;

function redisClient(url: string): Redis {
  if (!redis) {
    redis = new Redis(url, {
      connectTimeout: 2_000,
      commandTimeout: 1_500,
      maxRetriesPerRequest: 1,
      retryStrategy: (attempt) => (attempt <= 1 ? 200 : null),
    });
    redis.on("error", () => {
      /* request path falls back to fail-closed shared limit result */
    });
  }
  return redis;
}

function resetRedis(): void {
  redis?.disconnect();
  redis = null;
}

function positiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

function readCache(key: string): string | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() >= hit.expires) {
    cache.delete(key);
    return null;
  }
  return hit.body;
}

function writeCache(key: string, body: string): void {
  if (cache.size >= CACHE_MAX) {
    const now = Date.now();
    for (const [k, value] of cache) if (now >= value.expires) cache.delete(k);
    if (cache.size >= CACHE_MAX) cache.clear();
  }
  cache.set(key, { expires: Date.now() + CACHE_TTL_MS, body });
}

function serverConfig(): { cluster: Cluster; upstream: string } | null {
  const label = process.env.STRIKE_CLUSTER ?? process.env.NEXT_PUBLIC_SOLANA_CLUSTER;
  const upstream = process.env.RPC_UPSTREAM_URL;
  if ((label !== "devnet" && label !== "mainnet-beta") || !upstream) return null;
  return { cluster: label, upstream };
}

async function verifyUpstream(cluster: Cluster, upstream: string): Promise<void> {
  const key = `${cluster}:${upstream}`;
  if (verification?.key === key) return verification.promise;
  const promise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const res = await fetch(upstream, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 0, method: "getGenesisHash" }),
        signal: controller.signal,
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`genesis check HTTP ${res.status}`);
      const body = (await res.json()) as { result?: unknown };
      if (body.result !== GENESIS_HASH_FOR[cluster]) throw new Error("RPC genesis hash does not match configured cluster");
    } finally {
      clearTimeout(timer);
    }
  })();
  verification = { key, promise };
  try {
    await promise;
  } catch (e) {
    verification = null;
    throw e;
  }
}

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

async function sharedBackendHealthy(): Promise<boolean> {
  const redisUrl = process.env.REDIS_URL;
  if (redisUrl) {
    try {
      await redisClient(redisUrl).ping();
      return true;
    } catch {
      resetRedis();
      return false;
    }
  }
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (upstashUrl || upstashToken) return Boolean(upstashUrl && upstashToken);
  return true;
}

async function sharedLimited(ip: string): Promise<boolean> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  const redisUrl = process.env.REDIS_URL;
  if (!url && !token && !redisUrl) return false;
  const digest = createHash("sha256").update(ip).digest("hex").slice(0, 32);
  const key = `strike:rpc:${digest}`;

  if (url || token) {
    if (!url || !token) return true;
    try {
      const res = await fetch(`${url.replace(/\/$/, "")}/pipeline`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify([
          ["INCR", key],
          ["EXPIRE", key, 60, "NX"],
        ]),
        signal: AbortSignal.timeout(3_000),
        cache: "no-store",
      });
      if (!res.ok) return true;
      const result = (await res.json()) as { result?: unknown }[];
      return Number(result[0]?.result ?? 0) > MAX_PER_WINDOW;
    } catch {
      return true;
    }
  }

  try {
    const client = redisClient(redisUrl!);
    const count = await client.incr(key);
    if (count === 1) await client.expire(key, 60);
    return count > MAX_PER_WINDOW;
  } catch {
    resetRedis();
    return true;
  }
}

/** Prefer platform-owned headers; the final XFF hop is the trusted proxy address. */
function clientIp(req: Request): string {
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim();
  const cloudflare = req.headers.get("cf-connecting-ip");
  if (cloudflare) return cloudflare.trim();
  const forwarded = req.headers.get("x-forwarded-for");
  const last = forwarded?.split(",").at(-1)?.trim();
  return last || "unknown";
}

async function readLimited(req: Request, max: number): Promise<string | null> {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > max) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function readUpstream(res: Response): Promise<string | null> {
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > MAX_RESPONSE) return null;
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_RESPONSE) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function forward(config: { cluster: Cluster; upstream: string }, text: string): Promise<Response | null> {
  if (active >= MAX_CONCURRENT) return null;
  active += 1;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const upstream = await fetch(config.upstream, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: text,
      signal: controller.signal,
      cache: "no-store",
    });
    const out = await readUpstream(upstream);
    if (out === null) return new NextResponse(JSON.stringify({ error: "RPC response too large" }), { status: 502 });
    return new NextResponse(out, {
      status: upstream.status,
      headers: {
        "content-type": "application/json",
        "cache-control": "no-store",
        "x-strike-cluster": config.cluster,
      },
    });
  } catch {
    return new NextResponse(JSON.stringify({ error: "rpc upstream unavailable" }), { status: 502 });
  } finally {
    clearTimeout(timer);
    active -= 1;
  }
}

export async function GET() {
  const config = serverConfig();
  if (!config) return NextResponse.json({ status: "unconfigured" }, { status: 500 });
  try {
    await verifyUpstream(config.cluster, config.upstream);
    const limiter = await sharedBackendHealthy();
    if (!limiter) {
      return NextResponse.json(
        { status: "rate-limiter-unavailable", cluster: config.cluster, time: new Date().toISOString() },
        { status: 503, headers: { "cache-control": "no-store" } },
      );
    }
    return NextResponse.json(
      { status: "ok", cluster: config.cluster, time: new Date().toISOString() },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ status: "rpc-unavailable" }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}

export async function POST(req: Request) {
  const config = serverConfig();
  if (!config) {
    return NextResponse.json(
      { error: "RPC is not configured: set STRIKE_CLUSTER (or NEXT_PUBLIC_SOLANA_CLUSTER) and RPC_UPSTREAM_URL" },
      { status: 500 },
    );
  }
  const origin = req.headers.get("origin");
  const fetchSite = req.headers.get("sec-fetch-site");
  const forwardedHost = req.headers.get("x-forwarded-host");
  const host = forwardedHost ?? req.headers.get("host") ?? new URL(req.url).host;
  let sameOrigin = true;
  if (origin) {
    try {
      sameOrigin = new URL(origin).host === host;
    } catch {
      sameOrigin = false;
    }
  }
  if (!sameOrigin || (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none")) {
    return NextResponse.json({ error: "cross-origin RPC denied" }, { status: 403 });
  }
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ error: "content-type must be application/json" }, { status: 415 });
  }
  const ip = clientIp(req);
  if (limited(ip) || (await sharedLimited(ip))) {
    return NextResponse.json({ error: "rate limited" }, { status: 429 });
  }

  const text = await readLimited(req, MAX_BODY);
  if (text === null) return NextResponse.json({ error: "payload too large" }, { status: 413 });

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const parsed = parseRpcRequest(body);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: parsed.status });

  try {
    await verifyUpstream(config.cluster, config.upstream);
  } catch {
    return NextResponse.json({ error: "RPC cluster verification failed; writes disabled" }, { status: 502 });
  }

  if (parsed.request.method === "getProgramAccounts") {
    const key = `${config.cluster}:${config.upstream}:${text}`;
    const cached = readCache(key);
    if (cached) {
      return new NextResponse(cached, {
        headers: { "content-type": "application/json", "cache-control": "no-store", "x-strike-cluster": config.cluster },
      });
    }
    let pending = cacheInflight.get(key);
    if (!pending) {
      pending = forward(config, text).then(async (response) => {
        if (!response) return null;
        const body = await response.text();
        if (response.status === 200) writeCache(key, body);
        return { body, status: response.status };
      });
      cacheInflight.set(key, pending);
      void pending.finally(() => cacheInflight.delete(key)).catch(() => undefined);
    }
    const result = await pending;
    if (result === null) return NextResponse.json({ error: "rpc upstream unavailable" }, { status: 502 });
    return new NextResponse(result.body, {
      status: result.status,
      headers: { "content-type": "application/json", "cache-control": "no-store", "x-strike-cluster": config.cluster },
    });
  }

  const response = await forward(config, text);
  return response ?? NextResponse.json({ error: "RPC busy" }, { status: 503 });
}
