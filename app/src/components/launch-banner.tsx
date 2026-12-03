"use client";
import { useMarkets } from "./providers";
import { IS_MAINNET } from "@/lib/config";
import { phaseOf } from "@/lib/markets";
import { useNow } from "@/lib/hooks";

export function LaunchBanner() {
  const markets = useMarkets();
  const now = useNow();
  if (!IS_MAINNET) {
    return <Banner tone="amber" text="Devnet · test money · not insurance" />;
  }
  const open = (markets.data ?? []).filter((m) => now > 0 && phaseOf(m, now) === "open").length;
  if (markets.error && !markets.data) return <Banner tone="bad" text="Mainnet · market data unavailable" />;
  if (open > 0) return <Banner tone="good" text="Mainnet · real funds · not insurance" />;
  if (markets.data) return <Banner tone="amber" text="Mainnet beta · no live markets · not insurance" />;
  return <Banner tone="amber" text="Mainnet beta · checking markets" />;
}

function Banner({ tone, text }: { tone: "good" | "amber" | "bad"; text: string }) {
  const dot = tone === "good" ? "bg-good" : tone === "bad" ? "bg-bad" : "bg-amber";
  return (
    <div className="border-b border-line bg-panel">
      <p className="mx-auto flex max-w-6xl items-center justify-center gap-2 px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
        <span className={`size-1.5 rounded-full ${dot} ${tone === "good" ? "live-dot" : ""}`} />
        {text}
      </p>
    </div>
  );
}
