/**
 * Two-way sync of the journal with one file in Google Drive's hidden app folder: the same
 * JSON as a backup file, gzip-compressed (db/syncFileCodec.ts).
 *
 * One sync round:
 *  1. Ask Drive for the sync file's version. If neither Drive (same version as last
 *     time) nor this device (no edits since) changed, stop: nothing to do.
 *  2. Download the file and merge it with the local data, record by record: the newer
 *     `updatedAt` wins (see domain/syncMerge.ts). Write the winners from Drive locally.
 *  3. If Drive is missing anything, upload the merged copy. Just before uploading, check
 *     the version again; if another device uploaded meanwhile, start over.
 *
 * Trades are not synced: they are rebuilt from the (synced) fills, like after an import.
 * Uncompressed, the file has the same format as a backup file, so it can also be restored as a backup.
 *
 * Wiping everywhere: "Delete all data" with the Drive option replaces the file with an
 * empty one carrying a new `wipeId`. A device that had synced with the file before, and
 * hasn't seen that wipeId yet, erases its own data on its next sync (otherwise it would
 * upload everything again). A device connecting for the first time just merges.
 */
import { clearAllData, SCHEMA_VERSION, type JournalDB } from './schema';
import { BACKUP_APP, BACKUP_FORMAT, type BackupFile } from './backup';
import { mergeSnapshots, type Snapshot, type SyncRow } from '../domain/syncMerge';
import { nowIso, randomId } from '../domain/ids';
import { upgradeFileTables } from './fileUpgrade';
import { regroupAllTrades } from './importService';
import { removeDuplicateNames } from './lists';
import { NAMED_LISTS } from '../domain/namedLists';
import { packSyncFile, unpackSyncFile } from './syncFileCodec';

/** Kept from when the file was plain JSON, so devices find the file they already sync with. */
export const SYNC_FILE_NAME = 'trade-journal-sync.json';

/** Tables computed from other data; rebuilt after sync instead of being synced. */
const COMPUTED_TABLES = new Set(['trades']);
/** Settings that describe this device or browser, not the journal (accountFilter: which accounts this device shows). */
export const LOCAL_ONLY_SETTINGS = new Set(['schemaVersion', 'storagePersisted', 'lastBackupAt', 'accountFilter']);
/** Pulling changes to these means trades must be rebuilt. */
const TABLES_AFFECTING_TRADES = new Set(['fills', 'contractSpecs', 'settings']);

export const syncedTableNames = (db: JournalDB) => db.tables.map((t) => t.name).filter((n) => !COMPUTED_TABLES.has(n));

/** Does a write to this row count as a journal change that should be synced? */
export function isSyncedRow(table: string, row: unknown): boolean {
  if (COMPUTED_TABLES.has(table)) return false;
  if (table === 'settings') return !LOCAL_ONLY_SETTINGS.has(String((row as { key?: unknown } | undefined)?.key));
  return true;
}

// ---------- What sync needs from Google Drive (real one in sync/driveApi.ts, fake in tests) ----------

export interface SyncFileRef {
  id: string;
  /** Drive's version number for the file; it goes up on every change. */
  version: string;
}

export interface SyncDrive {
  findSyncFile(): Promise<SyncFileRef | null>;
  /** Current version, or null if the file no longer exists. */
  getVersion(fileId: string): Promise<string | null>;
  /** The file's bytes (gzip-compressed JSON, or plain JSON from older versions). */
  download(fileId: string): Promise<Blob>;
  create(content: Blob): Promise<SyncFileRef>;
  update(fileId: string, content: Blob): Promise<SyncFileRef>;
}

/** Remembered between sync rounds (in localStorage). */
export interface SyncMemory {
  fileId: string | null;
  /** Version of the file after the last successful sync. */
  version: string | null;
  /** The last wipe this device knows about (made here, or already applied here). */
  wipeId?: string | null;
}

export interface SyncResult {
  memory: SyncMemory;
  /** Records written on this device. */
  pulled: number;
  /** Whether this device uploaded. */
  pushed: boolean;
  /** False when nothing had changed on either side. */
  checked: boolean;
  /** This device's data was erased because the data was wiped from another device. */
  wiped: boolean;
}

/** Thrown when another device changed the file during this round (the round is retried). */
class RemoteChangedError extends Error {}

const MAX_ATTEMPTS = 3;

/**
 * Run one sync round. `localChanged` = this device has edits since the last sync.
 * Writes made here are tagged with `fromSync` on the transaction, so the change
 * tracker doesn't count them as local edits.
 */
export async function syncWithDrive(db: JournalDB, drive: SyncDrive, memory: SyncMemory, localChanged: boolean): Promise<SyncResult> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await syncOnce(db, drive, memory, localChanged);
    } catch (e) {
      if (!(e instanceof RemoteChangedError) || attempt >= MAX_ATTEMPTS) throw e;
    }
  }
}

async function syncOnce(db: JournalDB, drive: SyncDrive, memory: SyncMemory, localChanged: boolean): Promise<SyncResult> {
  // 1. Find the file and its version.
  let ref: SyncFileRef | null = null;
  if (memory.fileId) {
    const version = await drive.getVersion(memory.fileId);
    if (version !== null) ref = { id: memory.fileId, version };
  }
  ref ??= await drive.findSyncFile();
  if (ref && ref.id === memory.fileId && ref.version === memory.version && !localChanged) {
    return { memory, pulled: 0, pushed: false, checked: false, wiped: false };
  }

  // 2. Merge (after erasing this device's data if it was wiped elsewhere).
  const file = ref ? readSyncFile(await unpackSyncFile(await drive.download(ref.id))) : { tables: {}, wipeId: null };
  const remote = file.tables;
  const wipeId = file.wipeId ?? memory.wipeId ?? null;
  const syncedBefore = ref !== null && ref.id === memory.fileId && memory.version !== null;
  const wiped = syncedBefore && file.wipeId !== null && file.wipeId !== memory.wipeId;
  if (wiped) await clearAllData(db, true);
  const tables = syncedTableNames(db);
  const local = await readLocal(db, tables);
  const result = mergeSnapshots(local, remote, tables);

  let pulled = 0;
  const touched = Object.keys(result.toLocal);
  if (touched.length) {
    await db.transaction('rw', touched, async (tx) => {
      (tx as unknown as { fromSync?: boolean }).fromSync = true;
      for (const [table, rows] of Object.entries(result.toLocal)) {
        await db.table(table).bulkPut(rows);
        pulled += rows.length;
      }
    });
    if (touched.some((t) => TABLES_AFFECTING_TRADES.has(t))) await regroupAllTrades(db);
    // Two devices may each have created the same name (a level, playbook, tag, grade or category): keep one
    // (every device keeps the same one). That change is a local edit, so it goes to Drive on the next sync.
    if (NAMED_LISTS.some((l) => touched.includes(l.table))) await removeDuplicateNames(db);
  }
  if (wiped && !touched.length) await regroupAllTrades(db);

  // 3. Upload if Drive is missing something (or there's no file yet).
  if (!result.remoteNeedsUpdate && ref) return { memory: { fileId: ref.id, version: ref.version, wipeId }, pulled, pushed: false, checked: true, wiped };

  const content = await packSyncFile(JSON.stringify(toSyncFile(result.merged, wipeId)));
  let saved: SyncFileRef;
  if (ref) {
    if ((await drive.getVersion(ref.id)) !== ref.version) throw new RemoteChangedError();
    saved = await drive.update(ref.id, content);
  } else {
    if (await drive.findSyncFile()) throw new RemoteChangedError(); // another device created it meanwhile
    saved = await drive.create(content);
  }
  return { memory: { fileId: saved.id, version: saved.version, wipeId }, pulled, pushed: true, checked: true, wiped };
}

/** Contents for the sync file that wipes the data on every device (a new wipeId). */
export async function wipedSyncFile(): Promise<{ content: Blob; wipeId: string }> {
  const wipeId = randomId();
  return { content: await packSyncFile(JSON.stringify(toSyncFile({}, wipeId))), wipeId };
}

async function readLocal(db: JournalDB, tables: string[]): Promise<Snapshot> {
  const snapshot: Snapshot = {};
  for (const name of tables) {
    const rows = (await db.table(name).toArray()) as SyncRow[];
    snapshot[name] = rows.filter((r) => isSyncedRow(name, r));
  }
  return snapshot;
}

function toSyncFile(tables: Snapshot, wipeId: string | null): BackupFile {
  const file: BackupFile = { app: BACKUP_APP, format: BACKUP_FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt: nowIso(), tables };
  // The wipe marker stays in the file (devices that were offline still need to see it).
  return wipeId ? { ...file, wipeId } : file;
}

/** Read the sync file's text. Throws a readable Error if it's unusable. */
export function parseSyncFile(text: string): Snapshot {
  return readSyncFile(text).tables;
}

function readSyncFile(text: string): { tables: Snapshot; wipeId: string | null } {
  let data: Partial<BackupFile>;
  try {
    data = JSON.parse(text) as Partial<BackupFile>;
  } catch {
    throw new Error('The sync file in Google Drive is damaged (not valid JSON).');
  }
  if (data.app !== BACKUP_APP || typeof data.tables !== 'object' || data.tables === null) {
    throw new Error('The sync file in Google Drive is not a Trade Journal file.');
  }
  if (typeof data.schemaVersion !== 'number' || data.schemaVersion > SCHEMA_VERSION) {
    throw new Error('The data in Google Drive was saved by a newer version of the app. Update the app (reload the page) first.');
  }
  if (data.schemaVersion < 4) {
    throw new Error(
      'The data in Google Drive was saved by an older version of the app, which this one can’t read. Delete it (Settings → Danger zone, with “Also delete the data in Google Drive”), then sync again.',
    );
  }
  const out: Snapshot = {};
  for (const [name, rows] of Object.entries(data.tables)) {
    if (Array.isArray(rows)) out[name] = (rows as SyncRow[]).filter((r) => typeof r?.id === 'string' && isSyncedRow(name, r));
  }
  // An older file is read as the current version (db/fileUpgrade.ts).
  return { tables: upgradeFileTables(out as Record<string, SyncRow[]>, data.schemaVersion), wipeId: typeof data.wipeId === 'string' ? data.wipeId : null };
}
