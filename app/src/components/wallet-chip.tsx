"use client";
import { useEffect, useRef, useState } from "react";
import { solscanAccount } from "@/lib/config";
import { shortAddr } from "@/lib/format";
import { useWallet } from "./providers";
import { Button } from "./ui";

export function WalletChip() {
  const w = useWallet();
  const [open, setOpen] = useState(false);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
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

  const dot =
    w.status === "loading" || w.status === "funding"
      ? "bg-amber live-dot"
      : w.balances && w.balances.sol >= 0.003
        ? "bg-good"
        : w.balances
          ? "bg-amber"
          : "bg-bad";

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
          <span className="num">{w.balances.usdc.toLocaleString("en-US", { maximumFractionDigits: 0 })}<span className="ml-1 text-muted max-sm:hidden">mUSDC</span></span>
        ) : (
          <span className="text-muted">{w.status === "error" ? "Wallet error" : w.status === "funding" ? "Funding" : "Wallet"}</span>
        )}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Burner wallet"
          className="absolute right-0 top-full mt-2 w-[min(20rem,calc(100vw-2rem))] space-y-4 rounded-md border border-line-strong bg-panel p-4 shadow-2xl shadow-black/60"
        >
          <div className="space-y-1">
            <p className="eyebrow">Burner wallet · devnet</p>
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
              <p className="text-sm text-muted">Creating…</p>
            )}
          </div>

          <dl className="grid grid-cols-2 gap-3">
            <div>
              <dt className="eyebrow">mUSDC</dt>
              <dd className="num text-lg">{w.balances ? w.balances.usdc.toFixed(2) : "—"}</dd>
            </div>
            <div>
              <dt className="eyebrow">SOL</dt>
              <dd className="num text-lg">{w.balances ? w.balances.sol.toFixed(4) : "—"}</dd>
            </div>
          </dl>

{w.status === "funding" ? <p className="text-xs text-muted">Asking the pm-AMM faucet for 1,000 test mUSDC.</p> : null}
          {w.error ? <p className="text-xs text-bad">{w.error}</p> : null}
          {w.dripStatus === "requesting" ? (
            <p className="text-xs text-muted">Sending test SOL so you can pay transaction fees...</p>
          ) : null}
          {w.dripStatus === "done" ? <p className="text-xs text-ok">Test SOL received. You can trade.</p> : null}
          {w.balances && w.balances.sol < 0.003 && w.status !== "funding" ? (
            <p className="text-xs text-amber">
              Low on devnet SOL for fees.
              {w.dripStatus === "failed" ? (
                <>
                  Top-up unavailable ({w.dripError}). Get SOL at{" "}
                  <a href="https://faucet.solana.com" target="_blank" rel="noreferrer" className="underline underline-offset-4">
                    faucet.solana.com
                  </a>
                  .
                </>
              ) : (
                <>
                  Use the top-up button in this menu, or{" "}
                  <a href="https://faucet.solana.com" target="_blank" rel="noreferrer" className="underline underline-offset-4">
                    faucet.solana.com
                  </a>
                  .
                </>
              )}
              {w.dripStatus !== "requesting" ? (
                <Button variant="ghost" className="mt-2 w-full px-2 py-1.5 text-xs" onClick={() => void w.requestSol()}>
                  Get 0.02 test SOL
                </Button>
              ) : null}
            </p>
          ) : null}

          <p className="text-xs leading-relaxed text-muted">
            A key created in this browser and funded with test money. Anyone with access to this browser can read it.
          </p>

          {revealed ? (
            <div className="space-y-2">
              <p className="num break-all rounded border border-line bg-ink p-2 text-[11px] text-muted">{revealed}</p>
              <div className="flex gap-2">
                <Button variant="ghost" className="flex-1 px-2 py-1.5 text-xs" onClick={() => copy("key", revealed)}>
                  {copied === "key" ? "Copied" : "Copy key"}
                </Button>
                <Button variant="quiet" className="px-2 py-1.5 text-xs" onClick={() => setRevealed(null)}>
                  Hide
                </Button>
              </div>
            </div>
          ) : null}

          <div className="flex gap-2 border-t border-line pt-3">
            <Button
              variant="ghost"
              className="flex-1 px-2 py-1.5 text-xs"
              disabled={!addr}
              onClick={() => setRevealed(w.exportKey())}
            >
              Export key
            </Button>
            <Button
              variant="ghost"
              className="flex-1 px-2 py-1.5 text-xs hover:border-bad hover:text-bad"
              disabled={!addr}
              onClick={() => {
                if (window.confirm("Drop this wallet and create a new one? Positions in it stay on-chain but you lose the key unless you exported it.")) {
                  setRevealed(null);
                  w.reset();
                }
              }}
            >
              Reset
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
