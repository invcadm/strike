import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/space-grotesk/latin-400.css";
import "@fontsource/space-grotesk/latin-500.css";
import "@fontsource/space-grotesk/latin-600.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@solana/wallet-adapter-react-ui/styles.css";
import { Footer } from "@/components/footer";
import { Nav } from "@/components/nav";
import { Providers } from "@/components/providers";
import { IS_MAINNET } from "@/lib/config";
import "./globals.css";

export const metadata: Metadata = {
  title: "Strike · daily price markets settled by Pyth",
  description:
    "Hedge a liquidation level with a daily SOL price market on pm-AMM. Settled from a median of Pyth prices, no human picks the outcome.",
  applicationName: "Strike",
  keywords: [
    "prediction markets",
    "pm-AMM",
    "Pyth",
    "Solana",
    "SOL price market",
    "on-chain settlement",
    "hedge liquidation",
  ],
  category: "finance",
  robots: { index: true, follow: true },
  openGraph: {
    title: "Strike · daily price markets settled by Pyth",
    description:
      "A daily SOL price market on pm-AMM, settled by a median of on-chain Pyth prices. No human picks the winner.",
    type: "website",
    siteName: "Strike",
  },
  twitter: {
    card: "summary_large_image",
    title: "Strike · daily price markets settled by Pyth",
    description: "Hedge a liquidation level with a daily SOL price market, settled on-chain.",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#161617" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="flex min-h-dvh flex-col">
        <Providers>
          <div className="border-b border-line bg-panel">
            <p className="mx-auto flex max-w-6xl items-center justify-center gap-2 px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
              <span className={`size-1.5 rounded-full ${IS_MAINNET ? "bg-good" : "bg-amber"} live-dot`} />
              {IS_MAINNET ? "Mainnet · real funds · not insurance" : "Devnet · test money · not insurance"}
            </p>
          </div>
          <Nav />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-20 pt-10 sm:px-6 sm:pt-14">{children}</main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
