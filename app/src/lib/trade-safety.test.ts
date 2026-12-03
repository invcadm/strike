import { describe, expect, it } from "vitest";
import { AnchorProvider } from "@anchor-lang/core";
import { Connection, Keypair, SystemProgram, Transaction, VersionedTransaction } from "@solana/web3.js";
import { isExpiredWithoutResult, TxGate } from "./trade";
import { SubmittedTransactionError, trackSubmittedTransactions, transactionSignature } from "./submitted";
import { clearPendingTransaction, loadPendingTransaction } from "./pending";

describe("transaction submission safety", () => {
  it("rejects a second synchronous submission until the first finishes", () => {
    const gate = new TxGate();
    expect(gate.acquire()).toBe(true);
    expect(gate.acquire()).toBe(false);
    gate.release();
    expect(gate.acquire()).toBe(true);
  });

  it("never treats a processed transaction as expired", () => {
    expect(isExpiredWithoutResult(null, 101, 100)).toBe(true);
    expect(isExpiredWithoutResult({ confirmationStatus: "processed" }, 101, 100)).toBe(false);
  });

  it("preserves signature and expiry when confirmation fails after signing", async () => {
    const signer = Keypair.generate();
    const blockhash = Keypair.generate().publicKey.toBase58();
    const tx = new Transaction({ feePayer: signer.publicKey }).add(
      SystemProgram.transfer({ fromPubkey: signer.publicKey, toPubkey: Keypair.generate().publicKey, lamports: 1 }),
    );
    const wallet = {
      publicKey: signer.publicKey,
      signTransaction: async <T extends Transaction | VersionedTransaction>(transaction: T): Promise<T> => {
        (transaction as Transaction).sign(signer);
        return transaction;
      },
      signAllTransactions: async <T extends Transaction | VersionedTransaction>(transactions: T[]): Promise<T[]> => transactions,
    };
    const connection = {
      getLatestBlockhash: async () => ({ blockhash, lastValidBlockHeight: 12345 }),
    } as unknown as Connection;
    const provider = new AnchorProvider(connection, wallet, { commitment: "confirmed" });
    provider.sendAndConfirm = async () => {
      await provider.wallet.signTransaction(tx);
      throw new Error("fetch failed");
    };
    trackSubmittedTransactions(provider);

    try {
      await provider.sendAndConfirm(tx);
      expect.unreachable("sendAndConfirm should reject");
    } catch (e) {
      expect(e).toBeInstanceOf(SubmittedTransactionError);
      const submitted = e as SubmittedTransactionError;
      expect(submitted.submission.signature).toBe(transactionSignature(tx));
      expect(submitted.submission.lastValidBlockHeight).toBe(12345);
      expect(loadPendingTransaction(signer.publicKey.toBase58())?.submission.signature).toBe(transactionSignature(tx));
      clearPendingTransaction(signer.publicKey.toBase58(), transactionSignature(tx)!);
    }
  });
});
