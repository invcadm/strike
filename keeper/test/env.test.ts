import { describe, expect, it } from "vitest";
import { Keypair } from "@solana/web3.js";
import { assertInitKeySeparation, loadEnv } from "../src/env";

const KEY = JSON.stringify(Array.from(Keypair.generate().secretKey));

const base = (over: Record<string, string> = {}): NodeJS.ProcessEnv =>
  ({
    KEEPER_KEYPAIR_JSON: KEY,
    RPC_URL: "https://api.devnet.solana.com",
    ...over,
  }) as NodeJS.ProcessEnv;

describe("keeper env limits", () => {
  it("uses devnet defaults", () => {
    const e = loadEnv([], base());
    expect(e.windowBucketCount).toBe(15);
    expect(e.windowMinFilled).toBe(12);
    expect(e.maxConfBps).toBe(25);
  });

  it("uses the fast window for the fast series", () => {
    const e = loadEnv(["--series", "fast"], base());
    expect(e.windowBucketCount).toBe(5);
    expect(e.windowMinFilled).toBe(4);
  });

  it("defaults to tighter seed ceilings on mainnet", () => {
    const devnet = loadEnv([], base());
    const mainnet = loadEnv([], base({ RPC_URL: "https://api.mainnet-beta.solana.com" }));
    expect(mainnet.maxSeedUsdc).toBeLessThan(devnet.maxSeedUsdc);
    expect(mainnet.dailySeedCapUsdc).toBeLessThan(devnet.dailySeedCapUsdc);
  });

  it("does not leak devnet defaults into a mainnet keeper", () => {
    const mainnet = loadEnv([], base({ RPC_URL: "https://api.mainnet-beta.solana.com" }));
    expect(mainnet.collateralMint.toBase58()).toBe("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
    expect(mainnet.rpcFallbackUrl).toContain("mainnet");
  });

  it("fails closed when a seed exceeds the hard ceiling", () => {
    expect(() => loadEnv([], base({ STRIKE_SEED_USDC: "999999" }))).toThrow(/STRIKE_MAX_SEED_USDC/);
  });

  it("fails closed on an out-of-range settlement config", () => {
    expect(() => loadEnv([], base({ STRIKE_MAX_CONF_BPS: "20000" }))).toThrow(/STRIKE_MAX_CONF_BPS/);
    expect(() => loadEnv([], base({ STRIKE_MIN_FILLED: "99" }))).toThrow(/STRIKE_MIN_FILLED/);
    expect(() => loadEnv([], base({ STRIKE_BUCKET_COUNT: "61" }))).toThrow(/STRIKE_BUCKET_COUNT/);
  });

  it("allows creation to be disabled for a demo keeper", () => {
    expect(loadEnv([], base({ STRIKE_CREATE_ENABLED: "0" })).createEnabled).toBe(false);
    expect(loadEnv([], base()).createEnabled).toBe(true);
  });

  it("rejects a non-numeric limit", () => {
    expect(() => loadEnv([], base({ STRIKE_SEED_USDC: "lots" }))).toThrow(/must be a number/);
  });

  it("requires separate deploy payer and cold admin on mainnet init", () => {
    const keeper = Keypair.generate();
    const payer = Keypair.generate();
    const cold = Keypair.generate().publicKey.toBase58();
    const mainnet = (over: Record<string, string>) =>
      loadEnv(
        [],
        base({
          RPC_URL: "https://api.mainnet-beta.solana.com",
          KEEPER_KEYPAIR_JSON: JSON.stringify(Array.from(keeper.secretKey)),
          STRIKE_INIT_PAYER_KEYPAIR_JSON: JSON.stringify(Array.from(payer.secretKey)),
          STRIKE_CONFIG_ADMIN: cold,
          ...over,
        }),
      );

    expect(() => assertInitKeySeparation(mainnet({}))).not.toThrow();
    expect(() => assertInitKeySeparation(mainnet({ STRIKE_CONFIG_ADMIN: keeper.publicKey.toBase58() }))).toThrow(
      /Config.admin/,
    );
    expect(() => assertInitKeySeparation(mainnet({ STRIKE_CONFIG_ADMIN: payer.publicKey.toBase58() }))).toThrow(
      /Config.admin/,
    );
    expect(() =>
      assertInitKeySeparation(
        mainnet({
          STRIKE_INIT_PAYER_KEYPAIR_JSON: JSON.stringify(Array.from(keeper.secretKey)),
        }),
      ),
    ).toThrow(/init payer/);
  });

  it("enables authenticated Hermes backfill only with a key", () => {
    const enabled = loadEnv([], base({ PYTH_API_KEY: "secret" }));
    expect(enabled.hermesUrl).toBe("https://pyth.dourolabs.app/hermes");
    expect(enabled.hermesApiKey).toBe("secret");
    const core = loadEnv([], base({ PYTH_API_KEY: "pro-key", PYTH_CORE_API_KEY: "core-key" }));
    expect(core.hermesApiKey).toBe("core-key");
    expect(() => loadEnv([], base({ PYTH_HERMES_URL: "https://hermes.example" }))).toThrow(/PYTH_API_KEY/);
  });
});
