import { CLUSTER } from "./config";
import type { SubmittedTransaction } from "./submitted";

export const PENDING_TX_EVENT = "strike-pending-transaction";
const PREFIX = `strike-pending-transaction:${CLUSTER}:`;

export interface PendingTransaction {
  owner: string;
  label: string;
  submission: SubmittedTransaction;
}

const keyFor = (owner: string) => `${PREFIX}${owner}`;
const volatile = new Map<string, PendingTransaction>();
const storage = (): Storage | null => (typeof localStorage === "undefined" ? null : localStorage);

function valid(value: unknown): value is PendingTransaction {
  if (!value || typeof value !== "object") return false;
  const p = value as Partial<PendingTransaction>;
  const s = p.submission;
  return (
    typeof p.owner === "string" &&
    typeof p.label === "string" &&
    !!s &&
    typeof s.signature === "string" &&
    typeof s.blockhash === "string" &&
    Number.isSafeInteger(s.lastValidBlockHeight) &&
    s.lastValidBlockHeight > 0
  );
}

export function loadPendingTransaction(owner: string): PendingTransaction | null {
  const store = storage();
  if (!store) return volatile.get(owner) ?? null;
  try {
    const raw = store.getItem(keyFor(owner));
    if (!raw) {
      volatile.delete(owner);
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (valid(parsed) && parsed.owner === owner) {
      volatile.set(owner, parsed);
      return parsed;
    }
    volatile.delete(owner);
    store.removeItem(keyFor(owner));
  } catch {
    // Storage may be blocked. In-memory state still protects this page.
    return volatile.get(owner) ?? null;
  }
  return null;
}

export function savePendingTransaction(pending: PendingTransaction): void {
  volatile.set(pending.owner, pending);
  try {
    storage()?.setItem(keyFor(pending.owner), JSON.stringify(pending));
    if (typeof window !== "undefined") window.dispatchEvent(new Event(PENDING_TX_EVENT));
  } catch {
    // Submission remains in hook state; RPC status link still permits recovery.
  }
}

export function clearPendingTransaction(owner: string, signature?: string): void {
  try {
    if (signature) {
      const current = loadPendingTransaction(owner);
      if (current && current.submission.signature !== signature) return;
    }
    volatile.delete(owner);
    storage()?.removeItem(keyFor(owner));
    if (typeof window !== "undefined") window.dispatchEvent(new Event(PENDING_TX_EVENT));
  } catch {
    // Never block a successful on-chain confirmation on local storage cleanup.
  }
}
