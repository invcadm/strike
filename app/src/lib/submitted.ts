import type { AnchorProvider } from "@anchor-lang/core";
import type { Transaction, VersionedTransaction } from "@solana/web3.js";
import bs58 from "bs58";
import { clearPendingTransaction, savePendingTransaction } from "./pending";

export interface SubmittedTransaction {
  signature: string;
  blockhash: string;
  lastValidBlockHeight: number;
}

/** Confirmation failed after signing; a blind retry could duplicate the transaction. */
export class SubmittedTransactionError extends Error {
  constructor(
    readonly submission: SubmittedTransaction,
    readonly original: unknown,
  ) {
    super(`Transaction ${submission.signature} was submitted but confirmation is unresolved`, { cause: original });
    this.name = "SubmittedTransactionError";
  }
}

export function transactionSignature(tx: Transaction | VersionedTransaction): string | null {
  const bytes = "signature" in tx ? tx.signature : tx.signatures[0];
  return bytes && bytes.length > 0 ? bs58.encode(bytes) : null;
}

export function transactionBlockhash(tx: Transaction | VersionedTransaction): string | null {
  return "message" in tx ? tx.message.recentBlockhash : (tx.recentBlockhash ?? null);
}

/**
 * Preserve signature + expiry when Anchor's sendAndConfirm rejects after signing.
 * App transactions are serialized by the client gate in trade.ts, so one pending
 * submission per provider cannot be overwritten by another app trade.
 */
export function trackSubmittedTransactions(provider: AnchorProvider): void {
  const sendAndConfirm = provider.sendAndConfirm.bind(provider);
  const signTransaction = provider.wallet.signTransaction.bind(provider.wallet);
  let pending: SubmittedTransaction | null = null;
  let pendingExpiry: number | null = null;

  provider.wallet.signTransaction = async <T extends Transaction | VersionedTransaction>(tx: T): Promise<T> => {
    const signed = await signTransaction(tx);
    const signature = transactionSignature(signed);
    const blockhash = transactionBlockhash(signed);
    if (signature && blockhash && pendingExpiry !== null) {
      pending = { signature, blockhash, lastValidBlockHeight: pendingExpiry };
      // Cover tab close/crash after wallet approval but before RPC confirmation.
      savePendingTransaction({ owner: provider.wallet.publicKey.toBase58(), label: "Transaction", submission: pending });
    }
    return signed;
  };

  provider.sendAndConfirm = async (tx, signers, opts) => {
    pending = null;
    pendingExpiry = null;
    // PmAmm sends legacy transactions. Supply blockhash + matching expiry ourselves
    // so recovery never relies on a second, potentially different RPC sample.
    if ("recentBlockhash" in tx && (!tx.recentBlockhash || tx.recentBlockhash === "11111111111111111111111111111111")) {
      const latest = await provider.connection.getLatestBlockhash(opts?.preflightCommitment ?? "confirmed");
      tx.recentBlockhash = latest.blockhash;
      tx.lastValidBlockHeight = latest.lastValidBlockHeight;
    }
    if ("lastValidBlockHeight" in tx) pendingExpiry = tx.lastValidBlockHeight ?? null;
    try {
      const signature = await sendAndConfirm(tx, signers, opts);
      clearPendingTransaction(provider.wallet.publicKey.toBase58(), signature);
      pending = null;
      pendingExpiry = null;
      return signature;
    } catch (e) {
      const submission = pending;
      pending = null;
      if (submission) throw new SubmittedTransactionError(submission, e);
      throw e;
    }
  };
}
