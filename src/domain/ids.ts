/**
 * IDs and common record fields.
 *
 * Imported things (fills, trades, days) and seeded defaults get *deterministic* UUIDs
 * (UUID v5 = a hash of a name). Importing the same CSV on two devices therefore produces
 * the same IDs, so a future sync merges them instead of duplicating them.
 * Things the user creates by hand (tags, playbooks, ...) get random UUIDs (v4).
 */
import { v4 as uuidv4, v5 as uuidv5 } from 'uuid';
import type { BaseRecord } from './types';

// A fixed, arbitrary namespace for this app. Never change it, or IDs change too.
const NAMESPACE = '6f1c2a3e-8b4d-4e7a-9c11-2d3e4f5a6b7c';

export const fillIdFor = (source: string, externalId: string) => uuidv5(`fill|${source}|${externalId}`, NAMESPACE);
export const tradeIdFor = (tradeKey: string) => uuidv5(`trade|${tradeKey}`, NAMESPACE);
export const dayIdFor = (date: string) => uuidv5(`day|${date}`, NAMESPACE);
export const seedIdFor = (table: string, name: string) => uuidv5(`seed|${table}|${name}`, NAMESPACE);
/** The day-tag twin of a tag that was used on both trades and days before tags had kinds. */
export const dayTagIdFor = (tagId: string) => uuidv5(`daytag|${tagId}`, NAMESPACE);
export const randomId = () => uuidv4();

export const nowIso = () => new Date().toISOString();

/** The four BaseRecord fields for a brand-new record. */
export function newBase(id: string = randomId(), now: string = nowIso()): BaseRecord {
  return { id, createdAt: now, updatedAt: now, deleted: false };
}
