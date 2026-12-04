"use client";
import { useEffect, useRef, useState } from "react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { IS_MAINNET, solscanAccount } from "@/lib/config";
import { shortAddr } from "@/lib/format";
import { useWallet } from "./providers";
import { Button } from "./ui";

export function WalletChip() {
  const w = useWallet();
  const { setVisible } = useWalletModal();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [faucet, setFaucet] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [faucetMsg, setFaucetMsg] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const addr = w.publicKey?.toBase58() ?? "";
  const copy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* clipboard blocked: the text is visible to copy by hand */
    }
  };

  const dot = w.connecting || w.status === "loading" ? "bg-amber live-dot" : w.connected ? "bg-good" : "bg-bad";
  const ticker = "USDC";

  if (!w.connected) {
    return (
      <Button className="shrink-0 px-3 py-1.5 text-xs" onClick={() => setVisible(true)} disabled={w.connecting}>
        {w.connecting ? "Connecting…" : "Connect wallet"}
      </Button>
    );
  }

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="flex items-center gap-2 rounded border border-line-strong px-2.5 py-1.5 text-xs hover:border-amber"
      >
        <span className={`size-1.5 rounded-full ${dot}`} />
        {w.balances ? (
          <span className="num">
            {w.balances.usdc.toLocaleString("en-US", { maximumFractionDigits: 0 })}
            <span className="ml-1 text-muted max-sm:hidden">{ticker}</span>
          </span>
        ) : (
          <span className="text-muted">{w.status === "error" ? "Wallet error" : "Wallet"}</span>
        )}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Wallet"
          className="absolute right-0 top-full mt-2 w-[min(20rem,calc(100vw-2rem))] space-y-4 rounded-md border border-line-strong bg-panel p-4 shadow-2xl shadow-black/60"
        >
          <div className="space-y-1">
            <p className="eyebrow">{w.walletName ?? "Connected wallet"}</p>
            {addr ? (
              <div className="flex items-center justify-between gap-2">
                <a href={solscanAccount(addr)} target="_blank" rel="noreferrer" className="num text-sm hover:text-amber">
                  {shortAddr(addr, 6)}
                </a>
                <button type="button" className="text-xs text-muted hover:text-fg" onClick={() => copy("addr", addr)}>
                  {copied === "addr" ? "Copied" : "Copy"}
                </button>
              </div>
            ) : (
              <p className="text-sm text-muted">Connecting…</p>
            )}
          </div>

          <dl className="grid grid-cols-2 gap-3">
            <div>
              <dt className="eyebrow">{ticker}</dt>
              <dd className="num text-lg">{w.balances ? w.balances.usdc.toFixed(2) : "—"}</dd>
            </div>
            <div>
              <dt className="eyebrow">SOL</dt>
              <dd className="num text-lg">{w.balances ? w.balances.sol.toFixed(4) : "—"}</dd>
            </div>
          </dl>

          {w.error ? <p className="text-xs text-bad">{w.error}</p> : null}
          {w.balances && w.balances.sol < 0.003 ? (
            <p className="text-xs text-amber">Low on SOL for transaction fees.</p>
          ) : null}

          {!IS_MAINNET ? (
            <div className="space-y-1.5 border-t border-line pt-3">
              <Button
                variant="ghost"
                className="w-full px-2 py-1.5 text-xs"
                disabled={faucet === "loading" || !addr}
                onClick={async () => {
                  setFaucet("loading");
                  setFaucetMsg("");
                  try {
                    const res = await fetch("/api/devnet-faucet", {
                      method: "POST",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({ wallet: addr }),
                    });
                    const data = (await res.json()) as { ok?: boolean; amount?: number; error?: string };
                    if (!res.ok || !data.ok) throw new Error(data.error ?? "faucet failed");
                    setFaucet("done");
                    setFaucetMsg(`${data.amount ?? 1000} test mUSDC sent.`);
                    await w.refresh();
                  } catch (e) {
                    setFaucet("error");
                    setFaucetMsg((e as Error).message.slice(0, 120));
                  }
                }}
              >
                {faucet === "loading" ? "Sending…" : "Get 1,000 test USDC"}
              </Button>
              {faucetMsg ? (
                <p className={`text-xs ${faucet === "error" ? "text-bad" : "text-good"}`}>{faucetMsg}</p>
              ) : (
                <p className="text-[11px] text-dim">Devnet only. Test money has no value.</p>
              )}
            </div>
          ) : null}

          <div className="border-t border-line pt-3">
            <Button
              variant="ghost"
              className="w-full px-2 py-1.5 text-xs hover:border-bad hover:text-bad"
              onClick={() => {
                setOpen(false);
                void w.disconnect();
              }}
              disabled={w.disconnecting}
            >
              {w.disconnecting ? "Disconnecting…" : "Disconnect"}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}