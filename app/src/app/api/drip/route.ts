import { NextResponse } from "next/server";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { getAssociatedTokenAddress } from "@solana/spl-token";
import bs58 from "bs58";
import { DEFAULT_LIMITS, dripDecision, dripReasonText, isDevnetRpc, type DripLimits } from "@/lib/drip";
import { MUSDC_MINT, RPC_URL } from "@/lib/config";

// Needs web3.js + a signing keypair: Node runtime, never static.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Per-process state. Railway restarts reset it; the on-chain balance check still holds. */
const lastDrip = new Map<string, number>();
let day = new Date().toISOString().slice(0, 10);
let dailySpent = 0;

function limits(): DripLimits {
  const amountSol = Number(process.env.SOL_DRIP_AMOUNT_SOL ?? DEFAULT_LIMITS.amountLamports / LAMPORTS_PER_SOL);
  const capSol = Number(process.env.SOL_DRIP_DAILY_CAP_SOL ?? DEFAULT_LIMITS.dailyCapLamports / LAMPORTS_PER_SOL);
  return {
    ...DEFAULT_LIMITS,
    amountLamports: Math.round(amountSol * LAMPORTS_PER_SOL),
    dailyCapLamports: Math.round(capSol * LAMPORTS_PER_SOL),
  };
}

function hotWallet(): Keypair | null {
  const raw = process.env.SOL_DRIP_KEYPAIR;
  if (!raw) return null;
  try {
    const trimmed = raw.trim();
    if (trimmed.startsWith("[")) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(trimmed)));
    return Keypair.fromSecretKey(bs58.decode(trimmed));
  } catch {
    return null;
  }
}

function rollDay() {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) {
    day = today;
    dailySpent = 0;
  }
}

export async function POST(req: Request) {
  const lim = limits();

  if (!isDevnetRpc(RPC_URL)) {
    return NextResponse.json({ ok: false, error: "This endpoint only runs on devnet." }, { status: 403 });
  }

  let walletParam: unknown;
  try {
    ({ wallet: walletParam } = await req.json());
  } catch {
    return NextResponse.json({ ok: false, error: "Expected JSON body { wallet }." }, { status: 400 });
  }

  let wallet: PublicKey;
  try {
    wallet = new PublicKey(String(walletParam));
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid wallet address." }, { status: 400 });
  }

  const payer = hotWallet();
  if (!payer) {
    return NextResponse.json(
      { ok: false, error: "SOL drip is not configured (SOL_DRIP_KEYPAIR). Use faucet.solana.com." },
      { status: 503 },
    );
  }

  const conn = new Connection(RPC_URL, "confirmed");
  const key = wallet.toBase58();

  const [solLamports, usdcRaw] = await Promise.all([
    conn.getBalance(wallet).catch(() => 0),
    (async () => {
      try {
        const ata = await getAssociatedTokenAddress(MUSDC_MINT, wallet);
        const bal = await conn.getTokenAccountBalance(ata);
        return BigInt(bal.value.amount);
      } catch {
        return 0n;
      }
    })(),
  ]);

  rollDay();
  const decision = dripDecision(
    {
      solLamports,
      usdcRaw,
      lastDripAt: lastDrip.get(key) ?? null,
      dailySpentLamports: dailySpent,
      now: Date.now(),
    },
    lim,
  );

  if (!decision.ok) {
    const status = decision.reason === "has-sol" ? 200 : decision.reason === "daily-cap" ? 429 : 400;
    return NextResponse.json(
      { ok: false, reason: decision.reason, error: dripReasonText(decision.reason), sol: solLamports / LAMPORTS_PER_SOL },
      { status },
    );
  }

  try {
    const payerBalance = await conn.getBalance(payer.publicKey);
    if (payerBalance < lim.amountLamports) {
      return NextResponse.json(
        { ok: false, error: "The test-SOL wallet is empty. Use faucet.solana.com." },
        { status: 503 },
      );
    }

    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: payer.publicKey,
        toPubkey: wallet,
        lamports: lim.amountLamports,
      }),
    );
    tx.feePayer = payer.publicKey;
    const { blockhash } = await conn.getLatestBlockhash("confirmed");
    tx.recentBlockhash = blockhash;
    tx.sign(payer);
    const signature = await conn.sendRawTransaction(tx.serialize(), { maxRetries: 3 });
    await conn.confirmTransaction(signature, "confirmed");

    lastDrip.set(key, Date.now());
    dailySpent += lim.amountLamports;

    return NextResponse.json({
      ok: true,
      signature,
      amountSol: lim.amountLamports / LAMPORTS_PER_SOL,
      sol: (solLamports + lim.amountLamports) / LAMPORTS_PER_SOL,
    });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: `Could not send test SOL: ${(e as Error).message.slice(0, 160)}` },
      { status: 502 },
    );
  }
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    amountSol: limits().amountLamports / LAMPORTS_PER_SOL,
    minSolToSkip: limits().minSolLamports / LAMPORTS_PER_SOL,
    dailyCapSol: limits().dailyCapLamports / LAMPORTS_PER_SOL,
    configured: hotWallet() !== null,
    hint: "POST { wallet } to top up a burner on devnet.",
  });
}