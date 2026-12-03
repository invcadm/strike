import { LegalPage } from "@/components/legal";

export const metadata = {
  title: "Risk · Strike",
  description: "The main risks of using Strike markets: market, oracle, contract, liquidity, resolution and regulatory risk.",
};

export default function RiskPage() {
  return (
    <LegalPage eyebrow="Risk" title="Risk disclosure" updated="3 December 2026">
      <section>
        <h2>The short version</h2>
        <p>
          These are binary price markets. You can lose the entire amount you pay. Strike is not insurance,
          does not reimburse losses and does not track intraday wicks. Only use funds you can afford to
          lose.
        </p>
      </section>

      <section>
        <h2>Market risk</h2>
        <p>
          A YES or NO token can expire worthless. The price can move against you before expiry, and the
          settlement median can land on the other side of the strike even if the spot price touched your
          level earlier. A market pays a fixed amount or nothing; there is no partial payout.
        </p>
      </section>

      <section>
        <h2>Oracle risk</h2>
        <p>
          Settlement reads Pyth price updates. A feed can be stale, unavailable or unusually wide. The
          program rejects updates that are not fully verified, are outside their bucket or exceed the
          confidence limit, but a prolonged outage can leave too few filled buckets. In that case the
          gated admin fallback may resolve the market after a delay.
        </p>
      </section>

      <section>
        <h2>Smart-contract risk</h2>
        <p>
          The Strike program, pm-AMM and the tokens they use are software. They may contain bugs or be
          upgraded. The program has an upgrade authority, and pm-AMM has its own. An exploit, a bad upgrade
          or a governance action can affect positions and funds. There has been no independent audit of
          Strike or pm-AMM.
        </p>
      </section>

      <section>
        <h2>Liquidity risk</h2>
        <p>
          pm-AMM prices move with the size of your trade. A thin book can give you a worse fill, and there
          may be no counterparty when you want to sell before expiry. Seeded liquidity is house money for
          the demo and can be withdrawn or not replenished.
        </p>
      </section>

      <section>
        <h2>Resolution and fallback risk</h2>
        <p>
          The normal path is deterministic: 15 buckets, lower median, ties settle NO. If fewer than the
          minimum buckets are filled, an admin can call <code>fallback_settle</code> after a delay. That is
          a human decision, it is logged and the UI marks the market, but it is a trust assumption. A
          production deployment should replace it with a dispute window.
        </p>
      </section>

      <section>
        <h2>Wallet and key risk</h2>
        <p>
          You are responsible for your wallet. A lost key, a compromised device or a malicious signature
          can lose your funds. The app never asks for a seed phrase and never holds your private key. Check
          every transaction in your wallet before signing.
        </p>
      </section>

      <section>
        <h2>Regulatory risk</h2>
        <p>
          Prediction markets and tokenised assets are regulated differently across jurisdictions and the
          rules can change. You are responsible for confirming that your use is lawful where you are. The
          app may be unavailable or restricted in some places.
        </p>
      </section>

      <section>
        <h2>Experimental status</h2>
        <p>
          Mainnet is a beta deployment. Markets may be absent, illiquid or paused. Devnet markets use test
          money and have no value. Do not treat any APY, yield or return figure as a promise.
        </p>
      </section>

      <section>
        <h2>No recourse</h2>
        <p>
          There is no deposit insurance, no compensation scheme and no guarantee of recovery. If a market
          resolves against you, the premium is gone. If a contract is exploited, funds may be lost.
        </p>
      </section>
    </LegalPage>
  );
}