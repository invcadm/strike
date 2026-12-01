import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import { Footer } from "@/components/footer";
import { Nav } from "@/components/nav";
import { Providers } from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Strike · daily price markets settled by Pyth",
  description:
    "Hedge a liquidation level with a daily SOL price market on pm-AMM. Settled from a median of Pyth prices, no human picks the outcome. Devnet, test money.",
};

export const viewport: Viewport = { themeColor: "#0b0b0a", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh flex flex-col">
        <Providers>
          <div className="bg-amber text-ink">
            <p className="mx-auto max-w-6xl px-4 py-1 text-center font-mono text-[11px] uppercase tracking-[0.14em]">
              Devnet · test money · not insurance
            </p>
          </div>
          <Nav />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-20 pt-8 sm:px-6 sm:pt-12">{children}</main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
