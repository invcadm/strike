import { afterEach, describe, expect, it, vi } from "vitest";
import { clearPendingTransaction, loadPendingTransaction, savePendingTransaction } from "./pending";

const pending = {
  owner: "wallet-A",
  label: "Buy YES",
  submission: { signature: "sig-A", blockhash: "block-A", lastValidBlockHeight: 123 },
};

afterEach(() => vi.unstubAllGlobals());

function mockStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    key: (i) => [...values.keys()][i] ?? null,
    getItem: (k) => values.get(k) ?? null,
    setItem: (k, v) => void values.set(k, v),
    removeItem: (k) => void values.delete(k),
  };
}

describe("pending transaction persistence", () => {
  it("restores an uncertain submission after remount/reload", () => {
    vi.stubGlobal("localStorage", mockStorage());
    savePendingTransaction(pending);
    expect(loadPendingTransaction("wallet-A")).toEqual(pending);
    expect(loadPendingTransaction("wallet-B")).toBeNull();
  });

  it("clears only the matching submission", () => {
    vi.stubGlobal("localStorage", mockStorage());
    savePendingTransaction(pending);
    clearPendingTransaction("wallet-A", "different-signature");
    expect(loadPendingTransaction("wallet-A")).toEqual(pending);
    clearPendingTransaction("wallet-A", "sig-A");
    expect(loadPendingTransaction("wallet-A")).toBeNull();
  });
});
