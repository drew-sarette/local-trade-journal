/**
 * Settings changes that affect computed trades. Each one saves the change and then
 * rebuilds trades (regroupAllTrades), so P&L, fees and trading dates are never stale.
 */
import { newBase, nowIso, seedIdFor } from '../domain/ids';
import type { ContractSpec } from '../domain/types';
import { regroupAllTrades } from './importService';
import type { JournalDB } from './schema';
import { setSetting } from './settings';

/** True if `tz` is a timezone name this browser understands, e.g. "America/Chicago". */
export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export async function setDisplayTimeZone(db: JournalDB, tz: string): Promise<void> {
  if (!isValidTimeZone(tz)) throw new Error(`Unknown timezone "${tz}".`);
  await setSetting(db, 'displayTimeZone', tz);
  await regroupAllTrades(db);
}

export async function setDefaultFee(db: JournalDB, feePerContract: number): Promise<void> {
  if (!Number.isFinite(feePerContract) || feePerContract < 0) throw new Error('Fee must be zero or positive.');
  await setSetting(db, 'defaultFeePerContract', feePerContract);
  await regroupAllTrades(db);
}

// ---------- contract specs ----------

function checkSpecNumbers(pointValue: number, tickSize: number) {
  if (!(pointValue > 0)) throw new Error('Point value must be greater than 0.');
  if (!(tickSize > 0)) throw new Error('Tick size must be greater than 0.');
}

export async function updateContractSpec(
  db: JournalDB,
  id: string,
  patch: Partial<Pick<ContractSpec, 'pointValue' | 'tickSize'>>,
): Promise<void> {
  const spec = await db.contractSpecs.get(id);
  if (!spec) throw new Error('Contract not found.');
  const next = { ...spec, ...patch };
  checkSpecNumbers(next.pointValue, next.tickSize);
  await db.contractSpecs.put({ ...next, updatedAt: nowIso() });
  if (patch.pointValue !== undefined && patch.pointValue !== spec.pointValue) await regroupAllTrades(db);
}

export async function addContractSpec(db: JournalDB, rawRoot: string, pointValue: number, tickSize: number): Promise<void> {
  const root = rawRoot.trim().toUpperCase();
  if (!/^[A-Z0-9]+$/.test(root)) throw new Error('Root must be letters/digits, e.g. "ZN".');
  checkSpecNumbers(pointValue, tickSize);
  const existing = await db.contractSpecs.where('root').equals(root).first();
  if (existing && !existing.deleted) throw new Error(`${root} already exists.`);
  // Deterministic id per root (same as seeded specs), reviving a deleted one if present.
  const id = seedIdFor('contractSpecs', root);
  await db.contractSpecs.put({ ...newBase(id), createdAt: existing?.createdAt ?? nowIso(), root, pointValue, tickSize });
  await regroupAllTrades(db);
}

/** Delete a spec. Refused while any fill uses that product, since its P&L depends on it. */
export async function deleteContractSpec(db: JournalDB, id: string): Promise<void> {
  const spec = await db.contractSpecs.get(id);
  if (!spec) return;
  const used = (await db.fills.toArray()).some((f) => !f.deleted && f.root === spec.root);
  if (used) throw new Error(`${spec.root} has imported fills, so it can't be deleted. Edit its values instead.`);
  await db.contractSpecs.update(id, { deleted: true, updatedAt: nowIso() });
}
