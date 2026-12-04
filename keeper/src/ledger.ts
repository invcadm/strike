import fs from "node:fs";
import path from "node:path";
import type { SubmissionReceipt } from "./chain";

export interface PendingSeed {
  receipt: SubmissionReceipt;
  day: string;
  amountUsdc: number;
}

interface SpendEntry {
  amountUsdc: number;
  recordedAt: number;
}

interface SpendLedger {
  days: Record<string, Record<string, SpendEntry>>;
}

const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10);

function readJson<T>(file: string, empty: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return empty;
    throw new Error(`cannot read ledger ${file}: ${(e as Error).message}`, { cause: e });
  }
}

function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

/** Fail at startup, not at first deposit, when the persistent volume is missing/read-only. */
export function assertPendingSeedLedgerWritable(file: string): void {
  writeJson(file, readPendingSeeds(file));
}

export function assertSpendLedgerWritable(file: string): void {
  writeJson(file, readSpend(file));
}

export function readPendingSeeds(file: string): Record<string, PendingSeed> {
  const raw = readJson<Record<string, PendingSeed>>(file, {});
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error(`invalid pending seed ledger ${file}`);
  for (const [market, entry] of Object.entries(raw)) {
    const receipt = entry?.receipt;
    if (
      !receipt ||
      typeof receipt.signature !== "string" ||
      typeof receipt.blockhash !== "string" ||
      !Number.isSafeInteger(receipt.lastValidBlockHeight) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(entry.day) ||
      !Number.isFinite(entry.amountUsdc) ||
      entry.amountUsdc <= 0
    ) {
      throw new Error(`invalid pending seed entry for ${market} in ${file}`);
    }
  }
  return raw;
}

export function savePendingSeed(file: string, market: string, pending: PendingSeed): void {
  writeJson(file, { ...readPendingSeeds(file), [market]: pending });
}

export function clearPendingSeed(file: string, market: string): void {
  const ledger = readPendingSeeds(file);
  if (!ledger[market]) return;
  delete ledger[market];
  writeJson(file, ledger);
}

function readSpend(file: string): SpendLedger {
  const raw = readJson<SpendLedger>(file, { days: {} });
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error(`invalid spend ledger ${file}`);
  // Migrate the empty object written by the first startup guard.
  if (Object.keys(raw).length === 0) return { days: {} };
  if (!raw.days || typeof raw.days !== "object" || Array.isArray(raw.days)) {
    throw new Error(`invalid spend ledger ${file}`);
  }
  return raw;
}

export function spentOnDay(file: string, now = Date.now()): number {
  const entries = readSpend(file).days[utcDay(now)] ?? {};
  return Object.values(entries).reduce((sum, entry) => sum + entry.amountUsdc, 0);
}

/** Idempotent per (UTC day, market). Returns the day total after credit. */
export function creditSeed(
  file: string,
  market: string,
  day: string,
  amountUsdc: number,
  now = Date.now(),
): number {
  const ledger = readSpend(file);
  ledger.days[day] ??= {};
  ledger.days[day][market] ??= { amountUsdc, recordedAt: now };
  const cutoff = utcDay(now - 31 * 86_400_000);
  for (const key of Object.keys(ledger.days)) if (key < cutoff) delete ledger.days[key];
  writeJson(file, ledger);
  return Object.values(ledger.days[utcDay(now)] ?? {}).reduce((sum, entry) => sum + entry.amountUsdc, 0);
}
