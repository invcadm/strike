import { LegalPage } from "@/components/legal";

export const metadata = {
  title: "Privacy · Strike",
  description: "What Strike does and does not collect when you use the app.",
};

export default function PrivacyPage() {
  return (
    <LegalPage eyebrow="Privacy" title="Privacy policy" updated="3 December 2026">
      <section>
        <h2>Who we are</h2>
        <p>
          Strike is an open-source settlement project for pm-AMM on Solana. This policy covers the web app
          served from this domain. It does not cover third-party wallets, RPC providers or the Solana
          network itself.
        </p>
      </section>

      <section>
        <h2>What we collect</h2>
        <p>
          Strike has no accounts, no sign-up, no email collection and no analytics or advertising
          trackers. We do not set marketing cookies.
        </p>
        <ul>
          <li>
            <strong>Wallet address.</strong> When you connect a wallet, the app reads the public address so
            it can show balances and build transactions. The address is public on-chain. We do not store it
            on a server.
          </li>
          <li>
            <strong>RPC request metadata.</strong> The app sends Solana RPC calls through a same-origin
            proxy. The proxy processes your IP address in memory for rate limiting. If distributed rate
            limiting is enabled, it stores a one-way hash of the IP for at most 60 seconds. The upstream RPC
            provider receives the request. Hosting logs may retain request metadata such as IP address,
            timestamp and path.
          </li>
          <li>
            <strong>Theme preference.</strong> Your light/dark choice is stored in your browser&apos;s
            <code> localStorage</code> under <code>strike-theme</code>. It never leaves your device.
          </li>
          <li>
            <strong>Pending transaction recovery.</strong> If confirmation is interrupted, the app stores
            transaction signature, blockhash expiry and action label in <code>localStorage</code> until the
            transaction resolves or expires. This prevents duplicate submissions. It contains no private key.
          </li>
          <li>
            <strong>Wallet selection.</strong> The wallet adapter may remember which wallet you chose so it
            can reconnect. It does not store your private key; keys stay in your wallet.
          </li>
        </ul>
      </section>

      <section>
        <h2>On-chain data</h2>
        <p>
          Trades, positions, settlements and wallet addresses are written to Solana and are public and
          permanent. We cannot delete or edit on-chain data. Anyone can read it, including the proof pages
          that show how a market settled.
        </p>
      </section>

      <section>
        <h2>How we use data</h2>
        <ul>
          <li>To serve the app and read the market and price data you ask for.</li>
          <li>To rate-limit the RPC proxy and keep it available.</li>
          <li>To diagnose errors and protect the service from abuse.</li>
        </ul>
        <p>We do not sell personal data, and we do not use it for advertising.</p>
      </section>

      <section>
        <h2>Third parties</h2>
        <ul>
          <li>
            <strong>Solana RPC provider.</strong> The proxy forwards your JSON-RPC requests to the
            configured upstream. That provider sees the request and your IP address.
          </li>
          <li>
            <strong>Hosting.</strong> The app is hosted on Railway, which may process standard request
            logs.
          </li>
          <li>
            <strong>Devnet faucet.</strong> If you request test USDC, the app sends your public wallet
            address to the public pm-AMM devnet faucet. No private key is sent.
          </li>
          <li>
            <strong>Wallet providers.</strong> Phantom, Solflare and other wallets operate under their own
            privacy policies. We never receive your seed phrase or private key.
          </li>
        </ul>
      </section>

      <section>
        <h2>Your choices</h2>
        <ul>
          <li>Disconnect your wallet at any time; the app stops reading your balances.</li>
          <li>Clear <code>strike-theme</code>, pending-transaction records and site storage in your browser settings. Check transaction status in your wallet first.</li>
          <li>Use a different RPC endpoint or run the open-source app yourself.</li>
        </ul>
      </section>

      <section>
        <h2>Children</h2>
        <p>
          The app is not directed at children and is not intended for anyone who is not legally able to
          enter into the relevant transactions in their jurisdiction.
        </p>
      </section>

      <section>
        <h2>Changes</h2>
        <p>
          We may update this policy as the app changes. The date at the top shows the latest version.
          Material changes will be reflected here.
        </p>
      </section>

      <section>
        <h2>Contact</h2>
        <p>
          For privacy questions, open an issue or a private security advisory on the{" "}
          <a href="https://github.com/invincibleadm-stack/strike" target="_blank" rel="noreferrer">
            GitHub repository
          </a>
          .
        </p>
      </section>
    </LegalPage>
  );
}