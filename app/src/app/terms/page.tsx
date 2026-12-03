import { LegalPage } from "@/components/legal";

export const metadata = {
  title: "Terms · Strike",
  description: "Terms and conditions for using the Strike app and markets.",
};

export default function TermsPage() {
  return (
    <LegalPage eyebrow="Terms" title="Terms and conditions" updated="3 December 2026">
      <section>
        <h2>1. Acceptance</h2>
        <p>
          By using this app you agree to these terms. If you do not agree, do not use the app. If you use
          the app on behalf of an organisation, you confirm you are authorised to accept these terms for
          it.
        </p>
      </section>

      <section>
        <h2>2. What Strike is</h2>
        <p>
          Strike is open-source software that builds and submits Solana transactions to pm-AMM markets and
          displays on-chain data. It is <strong>non-custodial</strong>: we never hold your funds, your
          tokens or your private keys. Your wallet signs every transaction.
        </p>
        <p>
          Strike is not a broker, exchange, custodian, bank, investment adviser or fiduciary. Nothing in
          the app is financial, legal, tax or investment advice. We do not provide fiat on-ramps or
          off-ramps.
        </p>
      </section>

      <section>
        <h2>3. Eligibility and restrictions</h2>
        <p>
          You may use the app only if you are legally able to enter into the relevant transactions in your
          jurisdiction and are not subject to sanctions or prohibited from using the service. Prediction
          markets and tokenised assets are restricted or regulated in some places. You are responsible for
          complying with the laws that apply to you. Do not use the app where it is prohibited.
        </p>
      </section>

      <section>
        <h2>4. Experimental software</h2>
        <p>
          The program, keeper, SDK and app are experimental. Mainnet is a beta deployment and may have no
          live markets at any given time. Features may change, be suspended or fail. Interfaces,
          addresses and parameters may change without notice.
        </p>
      </section>

      <section>
        <h2>5. Your wallet</h2>
        <p>
          You control your wallet and its keys. We cannot recover a lost key, reverse a signed transaction
          or restore access to a wallet. Transactions on Solana are generally irreversible. Check the
          details in your wallet before you sign.
        </p>
      </section>

      <section>
        <h2>6. Markets and settlement</h2>
        <p>
          Each market&apos;s rule is stated on its page and enforced by the on-chain program. Settlement uses
          a lower median of recorded Pyth prices. Ties settle NO. If too few price buckets are filled, a
          gated admin fallback can resolve the market after a delay; those markets are marked as
          fallback-settled.
        </p>
        <p>
          A market pays a fixed amount if its rule resolves YES. It is not insurance, does not reimburse
          losses and does not track intraday wicks. Read the{" "}
          <a href="/risk">risk disclosure</a>.
        </p>
      </section>

      <section>
        <h2>7. Fees</h2>
        <p>
          pm-AMM charges a 2% fee on USDC swaps, split between the protocol DAO and the market creator (the
          Strike program). The app does not add a separate Strike trading fee. Solana network fees are
          paid by your wallet. You are responsible for any taxes that apply to you.
        </p>
      </section>

      <section>
        <h2>8. Risks</h2>
        <p>
          Using the app involves smart-contract, oracle, liquidity, market, regulatory and wallet risk. You
          can lose the full amount you pay. Do not use funds you cannot afford to lose. See the{" "}
          <a href="/risk">risk disclosure</a> for the main categories.
        </p>
      </section>

      <section>
        <h2>9. No warranty</h2>
        <p>
          The app and the program are provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo;, without
          warranties of any kind, express or implied, including merchantability, fitness for a particular
          purpose, title and non-infringement. We do not warrant that the service will be uninterrupted,
          error-free or free of harmful components.
        </p>
      </section>

      <section>
        <h2>10. Limitation of liability</h2>
        <p>
          To the maximum extent permitted by law, the operators and contributors of Strike are not liable
          for any indirect, incidental, special, consequential or punitive damages, or for any loss of
          profits, data, tokens or funds, arising out of or relating to your use of the app, the program or
          any market. Where liability cannot be excluded, it is limited to the amount you paid to use the
          app, which is zero.
        </p>
      </section>

      <section>
        <h2>11. Indemnity</h2>
        <p>
          You agree to indemnify and hold harmless the operators and contributors of Strike from claims,
          losses and expenses arising from your use of the app or your breach of these terms, to the extent
          permitted by law.
        </p>
      </section>

      <section>
        <h2>12. Intellectual property</h2>
        <p>
          The source code is released under the MIT licence. The Strike name, wordmark and visual identity
          are not licensed for misleading use. Third-party names and logos belong to their owners.
        </p>
      </section>

      <section>
        <h2>13. Changes and suspension</h2>
        <p>
          We may change, suspend or discontinue the app or these terms at any time. The date at the top
          shows the latest version. Continued use after a change means you accept the updated terms.
        </p>
      </section>

      <section>
        <h2>14. Governing law</h2>
        <p>
          These terms are governed by the laws applicable to the operator of this site, without regard to
          conflict-of-law rules. Nothing here limits mandatory consumer protections that apply to you.
        </p>
      </section>

      <section>
        <h2>15. Contact</h2>
        <p>
          Questions about these terms can be raised via the{" "}
          <a href="https://github.com/invincibleadm-stack/strike" target="_blank" rel="noreferrer">
            GitHub repository
          </a>
          .
        </p>
      </section>
    </LegalPage>
  );
}