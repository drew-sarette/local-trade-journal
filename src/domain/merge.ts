/**
 * Helpers for importing into existing data. Pure functions, no database.
 *
 * Import flow (the database layer does the I/O around these):
 *   1. dedupeFills: drop fills we already have (by broker fill ID).
 *   2. groupFills on ALL fills (old + new): grouping always starts from scratch, so an
 *      open trade from a previous import is completed naturally.
 *   3. reconcileTrades: compare the new grouping with stored trades by `key` to decide
 *      what to create, update or remove. Trade keys are stable, so journal data stays attached.
 */
import type { ComputedTrade } from './grouping';

export interface DedupeResult<T> {
  newFills: T[];
  duplicates: number;
}

/**
 * Keep only fills whose externalId is not already stored. Also drops repeats inside
 * the incoming list itself (e.g. two overlapping files imported together).
 */
export function dedupeFills<T extends { externalId: string }>(
  existingExternalIds: Set<string>,
  incoming: T[],
): DedupeResult<T> {
  const seen = new Set(existingExternalIds);
  const newFills: T[] = [];
  let duplicates = 0;
  for (const fill of incoming) {
    if (seen.has(fill.externalId)) {
      duplicates++;
    } else {
      seen.add(fill.externalId);
      newFills.push(fill);
    }
  }
  return { newFills, duplicates };
}

export interface ReconcileResult<S> {
  created: ComputedTrade[];
  /** Pairs of (stored trade, new computed values) where something changed. */
  updated: { stored: S; next: ComputedTrade }[];
  unchanged: number;
  /** Stored trades that no longer exist in the new grouping. */
  removed: S[];
}

/**
 * Compare freshly computed trades against stored (non-deleted) trades by `key`.
 * `stored` can be full Trade records; only `key` and the computed fields are compared.
 */
export function reconcileTrades<S extends ComputedTrade>(
  stored: S[],
  computed: ComputedTrade[],
): ReconcileResult<S> {
  const storedByKey = new Map(stored.map((t) => [t.key, t]));
  const computedKeys = new Set(computed.map((t) => t.key));
  const result: ReconcileResult<S> = { created: [], updated: [], unchanged: 0, removed: [] };

  for (const next of computed) {
    const existing = storedByKey.get(next.key);
    if (!existing) result.created.push(next);
    else if (computedFieldsDiffer(existing, next)) result.updated.push({ stored: existing, next });
    else result.unchanged++;
  }
  for (const t of stored) {
    if (!computedKeys.has(t.key)) result.removed.push(t);
  }
  return result;
}

/** True if any computed field differs (ignores id, timestamps and other database fields). */
function computedFieldsDiffer(a: ComputedTrade, b: ComputedTrade): boolean {
  const keys = Object.keys(b) as (keyof ComputedTrade)[];
  return keys.some((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
}
