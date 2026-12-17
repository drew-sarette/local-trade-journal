/**
 * Merging two copies of the journal (this device and Google Drive). Pure.
 *
 * Every record has a UUID `id` and an `updatedAt` time, and deletions are soft
 * (`deleted: true`), so merging is simple: for each id, the copy with the later
 * `updatedAt` wins ("last write wins"). A record that exists on one side only is kept.
 */

export interface SyncRow {
  id: string;
  updatedAt: string;
  [field: string]: unknown;
}

export type Snapshot = Record<string, SyncRow[]>; // table name → rows

export interface MergeResult {
  /** The merged copy of every table: what Drive should contain afterwards. */
  merged: Snapshot;
  /** Rows to write on this device (new or newer on Drive), per table. */
  toLocal: Snapshot;
  /** True if Drive is missing something this device has (it needs an upload). */
  remoteNeedsUpdate: boolean;
}

/** Which of two copies of the same record wins. Ties are broken the same way on every device. */
function localWins(local: SyncRow, remote: SyncRow): boolean {
  if (local.updatedAt !== remote.updatedAt) return local.updatedAt > remote.updatedAt; // ISO UTC strings sort by time
  return JSON.stringify(local) >= JSON.stringify(remote);
}

export function mergeSnapshots(local: Snapshot, remote: Snapshot, tables: string[]): MergeResult {
  const merged: Snapshot = {};
  const toLocal: Snapshot = {};
  let remoteNeedsUpdate = false;

  for (const table of tables) {
    const remoteById = new Map((remote[table] ?? []).map((r) => [r.id, r]));
    const out: SyncRow[] = [];
    const pull: SyncRow[] = [];

    for (const l of local[table] ?? []) {
      const r = remoteById.get(l.id);
      remoteById.delete(l.id);
      if (!r) {
        out.push(l); // only here
        remoteNeedsUpdate = true;
      } else if (localWins(l, r)) {
        out.push(l);
        if (JSON.stringify(l) !== JSON.stringify(r)) remoteNeedsUpdate = true;
      } else {
        out.push(r);
        pull.push(r);
      }
    }
    for (const r of remoteById.values()) {
      out.push(r); // only on Drive
      pull.push(r);
    }

    merged[table] = out;
    if (pull.length) toLocal[table] = pull;
  }
  return { merged, toLocal, remoteNeedsUpdate };
}
