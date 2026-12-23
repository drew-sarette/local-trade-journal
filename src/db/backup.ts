/**
 * Whole-database backup: export to one JSON file, and restore from it.
 *
 * The file contains every row of every table, including soft-deleted rows (future sync
 * needs to know about deletions). Any Blob values are stored as base64 (none today:
 * screenshots are links only; kept so a future binary field works without changes).
 */
import { nowIso } from '../domain/ids';
import { upgradeV4Tables } from '../domain/tagKinds';
import { SCHEMA_VERSION, type JournalDB } from './schema';

export const BACKUP_APP = 'offline-trade-journal';
export const BACKUP_FORMAT = 1;

export interface BackupFile {
  app: typeof BACKUP_APP;
  format: number;
  schemaVersion: number;
  exportedAt: string;
  tables: Record<string, Record<string, unknown>[]>;
  /** Only in the Drive sync file: set when the data was wiped everywhere (see db/sync.ts). */
  wipeId?: string;
}

// ---------- Blob <-> JSON ----------
// JSON can't hold binary data, so a Blob field becomes { __blob: "<base64>", type: "image/png" }.

interface EncodedBlob {
  __blob: string;
  type: string;
}

async function blobToJson(blob: Blob): Promise<EncodedBlob> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { __blob: btoa(binary), type: blob.type };
}

function jsonToBlob(value: EncodedBlob): Blob {
  const binary = atob(value.__blob);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: value.type });
}

const isEncodedBlob = (v: unknown): v is EncodedBlob =>
  typeof v === 'object' && v !== null && typeof (v as EncodedBlob).__blob === 'string';

/** Encode Blob fields of a row (top level only; that's where Blobs live in this schema). */
export async function encodeRow(row: Record<string, unknown>): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = { ...row };
  for (const [k, v] of Object.entries(row)) if (v instanceof Blob) out[k] = await blobToJson(v);
  return out;
}

export function decodeRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...row };
  for (const [k, v] of Object.entries(row)) if (isEncodedBlob(v)) out[k] = jsonToBlob(v);
  return out;
}

// ---------- export ----------

export async function exportDatabase(db: JournalDB): Promise<BackupFile> {
  const tables: BackupFile['tables'] = {};
  for (const table of db.tables) {
    const rows = (await table.toArray()) as Record<string, unknown>[];
    tables[table.name] = await Promise.all(rows.map(encodeRow));
  }
  return { app: BACKUP_APP, format: BACKUP_FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt: nowIso(), tables };
}

/** "trade-journal-backup-2026-12-16.json" (date = `date`, "YYYY-MM-DD"). */
export function backupFileName(date: string): string {
  return `trade-journal-backup-${date}.json`;
}

// ---------- import ----------

export interface BackupCheck {
  backup: BackupFile;
  /** Rows per table in the file. */
  counts: Record<string, number>;
}

/** Parse and validate a backup file's text. Throws an Error with a readable message if it's not usable. */
export function checkBackup(db: JournalDB, text: string): BackupCheck {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  const b = data as Partial<BackupFile>;
  if (typeof b !== 'object' || b === null || b.app !== BACKUP_APP) throw new Error('This is not a Trade Journal backup file.');
  if (b.format !== BACKUP_FORMAT) throw new Error(`Unsupported backup format (${String(b.format)}).`);
  if (typeof b.schemaVersion !== 'number' || b.schemaVersion > SCHEMA_VERSION) {
    throw new Error('This backup was made by a newer version of the app. Update the app first, then import it.');
  }
  if (b.schemaVersion < 4) throw new Error('This backup was made by an older version of the app, which this one can’t read.');
  if (typeof b.tables !== 'object' || b.tables === null) throw new Error('The backup has no tables.');

  const known = new Set(db.tables.map((t) => t.name));
  const counts: Record<string, number> = {};
  for (const [name, rows] of Object.entries(b.tables)) {
    if (!known.has(name)) throw new Error(`The backup has a table this app doesn’t know ("${name}").`);
    if (!Array.isArray(rows) || rows.some((r) => typeof r !== 'object' || r === null || typeof (r as { id?: unknown }).id !== 'string')) {
      throw new Error(`Table "${name}" in the backup is damaged (every row needs an id).`);
    }
  }
  // A version 4 backup is read as version 5: its tags sorted into trade and day tags.
  const tables = b.schemaVersion < SCHEMA_VERSION ? upgradeV4Tables(b.tables as BackupFile['tables']) : (b.tables as BackupFile['tables']);
  for (const [name, rows] of Object.entries(tables)) counts[name] = rows.length;
  return { backup: { ...(b as BackupFile), schemaVersion: SCHEMA_VERSION, tables }, counts };
}

/**
 * Replace ALL data with the backup's contents, in one transaction: if anything fails,
 * the current data is left untouched. Tables missing from the backup end up empty.
 */
export async function restoreBackup(db: JournalDB, check: BackupCheck): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) {
      await table.clear();
      const rows = check.backup.tables[table.name];
      if (rows?.length) await table.bulkAdd(rows.map(decodeRow));
    }
  });
}

/** Current row counts per table (for comparing with a backup before replacing). */
export async function tableCounts(db: JournalDB): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const table of db.tables) counts[table.name] = await table.count();
  return counts;
}

/** Delete everything and start fresh (defaults are seeded again on the next open). */
export async function deleteAllData(db: JournalDB): Promise<void> {
  await db.delete();
  await db.open();
}
