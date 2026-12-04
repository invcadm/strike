"use client";
import { solscanAccount, IS_MAINNET } from "@/lib/config";
import { useNow } from "@/lib/hooks";
import { usd } from "@/lib/format";
import { useSolPrice } from "./providers";
import { Skeleton } from "./ui";

export function LivePrice({ compact = false }: { compact?: boolean }) {
  const p = useSolPrice();
  const now = useNow();
  const d = p.data;
  if (compact) {
    return (
      <span className="num inline-flex items-center gap-2">
        <span className="live-dot size-1.5 rounded-full bg-fg" />
        SOL {d ? usd(d.price) : "—"}
      </span>
    );
  }
  const age = d && now ? now - d.publishTime : null;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <p className="eyebrow flex items-center gap-2">
          <span className="live-dot size-1.5 rounded-full bg-fg" />
          SOL / USD · Pyth
        </p>
        {d ? (
          <a href={solscanAccount(d.account)} target="_blank" rel="noreferrer" className="eyebrow transition-colors hover:text-fg">
            feed
          </a>
        ) : null}
      </div>
      {d ? (
        <p className="num text-[clamp(2.4rem,6.5vw,3.4rem)] leading-none tracking-tight">{usd(d.price)}</p>
      ) : p.error ? (
        <p className="text-sm text-bad">Price unavailable: {p.error}</p>
      ) : (
        <Skeleton className="h-14 w-56" />
      )}
      <p className="num text-[11px] text-muted">
        {d ? (
          <>
            ± {usd(d.conf, 3)} conf · published {age != null ? `${Math.max(age, 0)}s ago` : "—"}
          </>
        ) : IS_MAINNET ? (
          "Pyth push feed"
        ) : (
          "devnet push feed, updates about every 77s"
        )}
      </p>
    </div>
  );
}
