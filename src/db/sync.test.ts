// Two "devices" (two in-memory databases) syncing through a fake Google Drive.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { describeWithSamples, itWithSamples, readSample } from '../test/samples';
import { checkBackup } from './backup';
import { deleteTrades } from './deletion';
import { importFiles } from './importService';
import { updateJournal } from './journal';
import { clearAllData, JournalDB } from './schema';
import { getSetting, setSetting } from './settings';
import { createLevel } from './levelGroups';
import { setTradeLevels } from './journal';
import { parseSyncFile, syncWithDrive, wipedSyncFile, type SyncDrive, type SyncFileRef, type SyncMemory } from './sync';
import { unpackSyncFile } from './syncFileCodec';
import { findOrCreateTag } from './tags';

const fillsCsv = readSample('Fills.csv');

/** In-memory stand-in for the sync file in Drive's app folder. */
class FakeDrive implements SyncDrive {
  file: { id: string; version: number; content: Blob } | null = null;
  uploads = 0;
  /** Called before each version check (to simulate another device uploading mid-round). */
  onGetVersion: (() => void) | null = null;

  private ref(): SyncFileRef | null {
    return this.file ? { id: this.file.id, version: String(this.file.version) } : null;
  }
  async findSyncFile() {
    return this.ref();
  }
  async getVersion(id: string) {
    this.onGetVersion?.();
    return this.file?.id === id ? String(this.file.version) : null;
  }
  async download(id: string) {
    if (this.file?.id !== id) throw new Error('not found');
    return this.file.content;
  }
  async create(content: Blob) {
    this.uploads++;
    this.file = { id: 'file-1', version: 1, content };
    return this.ref()!;
  }
  async update(id: string, content: Blob) {
    if (this.file?.id !== id) throw new Error('not found');
    this.uploads++;
    this.file = { id, version: this.file.version + 1, content };
    return this.ref()!;
  }
}

let a: JournalDB;
let b: JournalDB;
let drive: FakeDrive;
let memA: SyncMemory;
let memB: SyncMemory;
const empty: SyncMemory = { fileId: null, version: null };

beforeEach(async () => {
  a = new JournalDB(`a-${Math.random()}`);
  b = new JournalDB(`b-${Math.random()}`);
  await Promise.all([a.open(), b.open()]);
  // These tests count and compare tags: start without the starter tags.
  await Promise.all([a, b].flatMap((d) => [d.tags.clear(), d.tagCategories.clear()]));
  drive = new FakeDrive();
  memA = empty;
  memB = empty;
});
afterEach(async () => {
  await Promise.all([a.delete(), b.delete()]);
});

const syncA = async (changed = true) => (memA = (await syncWithDrive(a, drive, memA, changed)).memory);
const syncB = async (changed = true) => (memB = (await syncWithDrive(b, drive, memB, changed)).memory);

describe('syncWithDrive', () => {
  itWithSamples('first sync creates the file; another device gets everything and rebuilds trades', async () => {
    await setSetting(a, 'displayTimeZone', 'America/Chicago');
    await importFiles(a, [{ name: 'Fills.csv', text: fillsCsv }], { accountOverride: null });
    const tradeId = (await a.trades.toArray())[0].id;
    await updateJournal(a, tradeId, { notes: 'from A' });

    await syncA();
    expect(drive.uploads).toBe(1);

    const r = await syncWithDrive(b, drive, memB, false);
    expect(r.pulled).toBeGreaterThan(279);
    expect(r.pushed).toBe(false);
    expect(await b.fills.count()).toBe(279);
    expect(await b.trades.count()).toBe(await a.trades.count()); // rebuilt, not synced
    expect((await b.tradeJournals.get(tradeId))?.notes).toBe('from A');
    expect(await getSetting(b, 'displayTimeZone')).toBe('America/Chicago');
  });

  it('edits flow both ways; the later edit of the same record wins', async () => {
    const tagId = await findOrCreateTag(a, 'fomo', 'trade');
    await syncA();
    await syncB(false);
    expect((await b.tags.get(tagId))?.name).toBe('fomo');

    await new Promise((r) => setTimeout(r, 5)); // make timestamps differ
    await b.tags.update(tagId, { name: 'FOMO', updatedAt: new Date().toISOString() });
    await syncB();
    await syncA(false);
    expect((await a.tags.get(tagId))?.name).toBe('FOMO');
  });

  it('the same level created on two devices ends up once on both, with the trades moved to it', async () => {
    await syncA();
    await syncB();
    const onA = await createLevel(a, 'Round number', null);
    await new Promise((r) => setTimeout(r, 5)); // B's is created later
    const onB = await createLevel(b, 'round NUMBER', null);
    await setTradeLevels(b, 't', [onB]);
    await syncA();
    await syncB(); // B gets A's level and merges its own into it
    await syncB(); // and sends that to Drive
    await syncA(false);
    for (const device of [a, b]) {
      const listed = (await device.levelNames.toArray()).filter((l) => !l.deleted && l.name.toLowerCase() === 'round number');
      expect(listed.map((l) => l.id)).toEqual([onA]);
      expect((await device.tradeJournals.get('t'))?.levelNameIds).toEqual([onA]);
    }
  });

  it('does nothing when neither side changed', async () => {
    await syncA();
    const r = await syncWithDrive(a, drive, memA, false);
    expect(r.checked).toBe(false);
    expect(drive.uploads).toBe(1);
  });

  it('a fresh device does not overwrite edited defaults with its own defaults', async () => {
    const aPlus = (await a.grades.toArray()).find((g) => g.label === 'A+')!;
    await a.grades.update(aPlus.id, { label: 'A++', updatedAt: new Date().toISOString() });
    await syncA();
    await syncB(true); // B is "new" and has the seeded grades
    expect((await b.grades.get(aPlus.id))?.label).toBe('A++');
    await syncA(false);
    expect((await a.grades.get(aPlus.id))?.label).toBe('A++');
  });

  it('device-only settings are not synced', async () => {
    await setSetting(a, 'lastBackupAt', '2026-12-01T00:00:00.000Z');
    await syncA();
    await syncB(false);
    expect(await getSetting(b, 'lastBackupAt')).toBeNull();
  });

  it('starts over when another device uploads in the middle of a round', async () => {
    await syncA();
    await syncB(false);
    await findOrCreateTag(a, 'from-a', 'trade');
    await findOrCreateTag(b, 'from-b', 'trade');
    // B uploads (to a copy of the drive) ...
    const other = new FakeDrive();
    other.file = { ...drive.file! };
    memB = (await syncWithDrive(b, other, memB, true)).memory;
    // ... and that upload lands while A is in the middle of its round: after A's first
    // version check, before the check that precedes A's upload.
    let calls = 0;
    drive.onGetVersion = () => {
      if (++calls === 2) drive.file = { ...other.file! };
    };
    const r = await syncWithDrive(a, drive, memA, true);
    memA = r.memory;
    expect(r.pushed).toBe(true);
    await syncB(false);
    const names = async (db: JournalDB) => (await db.tags.toArray()).map((t) => t.name).sort();
    expect(await names(a)).toEqual(['from-a', 'from-b']);
    expect(await names(b)).toEqual(['from-a', 'from-b']);
  });

  it('the sync file is a valid backup file, once decompressed', async () => {
    await findOrCreateTag(a, 'x', 'trade');
    await syncA();
    expect(checkBackup(a, await unpackSyncFile(drive.file!.content)).counts.tags).toBe(1);
  });

  it('the sync file is gzip-compressed, and much smaller than its JSON', async () => {
    for (let i = 0; i < 200; i++) await findOrCreateTag(a, `tag number ${i}`, 'trade');
    await syncA();
    const bytes = new Uint8Array(await drive.file!.content.arrayBuffer());
    expect([bytes[0], bytes[1]]).toEqual([0x1f, 0x8b]);
    const json = await unpackSyncFile(drive.file!.content);
    expect(bytes.length).toBeLessThan(json.length / 4);
  });

  it('reads a plain JSON sync file from an older version, and replaces it with a compressed one', async () => {
    await findOrCreateTag(a, 'old', 'trade');
    await syncA();
    const json = await unpackSyncFile(drive.file!.content);
    drive.file = { ...drive.file!, version: drive.file!.version + 1, content: new Blob([json], { type: 'application/json' }) };
    await syncB(false);
    expect((await b.tags.toArray()).map((t) => t.name)).toEqual(['old']);
    await findOrCreateTag(b, 'new', 'trade');
    await syncB(true);
    expect(new Uint8Array(await drive.file!.content.slice(0, 2).arrayBuffer())).toEqual(new Uint8Array([0x1f, 0x8b]));
  });

  itWithSamples('a deleted trade is deleted on the other device too', async () => {
    await importFiles(a, [{ name: 'Fills.csv', text: fillsCsv }], { accountOverride: null });
    await syncA();
    await syncB(false);
    const alive = async (db: JournalDB) => (await db.trades.toArray()).filter((t) => !t.deleted).length;
    const count = await alive(b);

    const trade = (await a.trades.toArray())[0];
    const deleted = await deleteTrades(a, [trade.id]);
    await syncA();
    await syncB(false);
    expect(await alive(b)).toBe(count - deleted);
    expect((await b.trades.get(trade.id))?.deleted).toBe(true);
  });

  describeWithSamples('wiping everywhere', () => {
    /** What "Delete all data" with the Drive option does on device A. */
    async function wipeFromA() {
      const { content, wipeId } = await wipedSyncFile();
      const saved = await drive.update(memA.fileId!, content);
      memA = { fileId: saved.id, version: saved.version, wipeId };
      await clearAllData(a, true);
    }

    it('a device that synced before deletes its data on its next sync, once', async () => {
      await importFiles(a, [{ name: 'Fills.csv', text: fillsCsv }], { accountOverride: null });
      await findOrCreateTag(a, 'fomo', 'trade');
      await syncA();
      await syncB(false);
      expect(await b.fills.count()).toBe(279);

      await wipeFromA();
      const r = await syncWithDrive(b, drive, memB, false);
      memB = r.memory;
      expect(r.wiped).toBe(true);
      expect(await b.fills.count()).toBe(0);
      expect(await b.trades.count()).toBe(0);
      expect((await b.tags.toArray()).map((t) => t.name)).not.toContain('fomo');
      expect(await b.grades.count()).toBeGreaterThan(0); // defaults are back

      // New data after the wipe syncs normally and is not wiped again.
      await findOrCreateTag(b, 'after', 'trade');
      const r1 = await syncWithDrive(b, drive, memB, true);
      expect(r1.wiped).toBe(false);
      memB = r1.memory;
      const r2 = await syncWithDrive(a, drive, memA, false);
      expect(r2.wiped).toBe(false);
      // The wipe reseeded the starter tags on both devices; the new tag came across.
      expect((await a.tags.toArray()).map((t) => t.name)).toContain('after');
      expect((await a.tags.toArray()).map((t) => t.name)).not.toContain('fomo');
    });

    it('a device connecting for the first time after a wipe keeps its data', async () => {
      await syncA();
      await wipeFromA();
      await findOrCreateTag(b, 'mine', 'trade');
      const r = await syncWithDrive(b, drive, memB, true);
      expect(r.wiped).toBe(false);
      expect((await b.tags.toArray()).map((t) => t.name)).toEqual(['mine']);
    });
  });

  it('refuses data from a newer app version', () => {
    const text = JSON.stringify({ app: 'offline-trade-journal', format: 1, schemaVersion: 999, tables: {} });
    expect(() => parseSyncFile(text)).toThrow('newer version');
  });
});
