# Message to @mathis_btc (Telegram): bulk mUSDC request

Hi Mathis! I'm building **Strike** for the PREDICT hackathon. It's an open-source Pyth settlement engine for pm-AMM: a Strike program creates daily SOL/ETH/BTC price markets on pm-AMM through CPI. Its PDA is `market.authority`, and it resolves each market from a median of Pyth prices over a fixed window after trading closes, so no human picks the outcome. Perp traders use these markets to hedge their liquidation level ("SOL closes below $X today").

I ran pm-AMM quotes for low-odds strikes (3–5%). A $500 payout needs about **20k mUSDC of seed liquidity per strike** to stay within ~7% of fair price. With 1k it costs 2–3x fair. Depth also decays with √(time left), so we top up during the day.

Could you send a bulk mUSDC drip to our keeper wallet on devnet?

- Keeper: `F9kanpnEoV7yBvqnWyPPoPDZ9SX8G6N5EVqm8vjuTqpe`
- Ask: **~150k mUSDC** (2–3 strikes × 20k × a few daily cycles; LP capital is partly recycled at expiry). Plus **~5 devnet SOL** if you have any spare, for the program deploy and market rent.

Everything stays on devnet, labelled test money. The resolver is MIT and I'm happy to open a PR upstream (Pyth settlement adapter for pm-AMM) if it's useful. Thanks!
