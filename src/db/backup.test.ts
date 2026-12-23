import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { describeWithSamples, readSample } from '../test/samples';
import { backupFileName, checkBackup, decodeRow, deleteAllData, encodeRow, exportDatabase, restoreBackup, tableCounts } from './backup';
import { updateDay } from './days';
import { importFiles } from './importService';
import { updateJournal } from './journal';
import { DEFAULT_GRADES, JournalDB } from './schema';
import { setSetting } from './settings';
import { findOrCreateTag } from './tags';

const fillsCsv = readSample('Fills.csv');

let db: JournalDB;
const extraDbs: JournalDB[] = [];
const freshDb = async () => {
  const d = new JournalDB(`test-${Math.random()}`);
  await d.open();
  extraDbs.push(d);
  return d;
};

beforeEach(async () => {
  db = await freshDb();
  await setSetting(db, 'displayTimeZone', 'America/Chicago');
  await importFiles(db, [{ name: 'Fills.csv', text: fillsCsv }], { accountOverride: null });
  const [trade] = await db.trades.toArray();
  const tag = await findOrCreateTag(db, 'mistake: chased', 'trade');
  await updateJournal(db, trade.id, { notes: 'late entry', tagIds: [tag], stopPrice: 26500 });
  await updateDay(db, '2026-12-08', { notes: 'choppy' });
});
afterEach(async () => {
  for (const d of extraDbs.splice(0)) await d.delete();
});

/** Everything in a database, as plain data, for comparing. */
async function snapshot(d: JournalDB) {
  const out: Record<string, unknown[]> = {};
  for (const t of d.tables) out[t.name] = (await t.toArray()).sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return out;
}

describeWithSamples('backup', () => {
  it('export → JSON text → import into another database gives identical data', async () => {
    const text = JSON.stringify(await exportDatabase(db));
    const target = await freshDb();
    await findOrCreateTag(target, 'something that will be replaced', 'trade');

    const check = checkBackup(target, text);
    expect(check.counts.fills).toBe(279);
    await restoreBackup(target, check);

    expect(await snapshot(target)).toEqual(await snapshot(db));
  });

  it('keeps soft-deleted rows (needed for future sync)', async () => {
    const tag = (await db.tags.toArray())[0];
    await db.tags.update(tag.id, { deleted: true });
    const backup = await exportDatabase(db);
    expect(backup.tables.tags.find((t) => t.id === tag.id)).toMatchObject({ deleted: true });
  });

  it('refuses files that are not usable, and changes nothing', async () => {
    const before = await tableCounts(db);
    expect(() => checkBackup(db, 'not json')).toThrow('not valid JSON');
    expect(() => checkBackup(db, '{"app":"other"}')).toThrow('not a Trade Journal backup');
    const good = await exportDatabase(db);
    expect(() => checkBackup(db, JSON.stringify({ ...good, schemaVersion: 99 }))).toThrow('newer version');
    expect(() => checkBackup(db, JSON.stringify({ ...good, tables: { tags: [{ name: 'no id' }] } }))).toThrow('damaged');
    expect(await tableCounts(db)).toEqual(before);
  });

  it('refuses backups from older versions, and tables it does not know', async () => {
    const good = await exportDatabase(db);
    expect(() => checkBackup(db, JSON.stringify({ ...good, schemaVersion: 2 }))).toThrow('older version');
    expect(() => checkBackup(db, JSON.stringify({ ...good, tables: { ...good.tables, priceBars: [{ id: 'b1' }] } }))).toThrow('priceBars');
  });

  it('round-trips binary data (screenshots)', async () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255]);
    const encoded = await encodeRow({ id: 's1', blob: new Blob([bytes], { type: 'image/png' }) });
    const decoded = decodeRow(JSON.parse(JSON.stringify(encoded))) as { blob: Blob };
    expect(decoded.blob.type).toBe('image/png');
    expect([...new Uint8Array(await decoded.blob.arrayBuffer())]).toEqual([...bytes]);
  });

  it('file name and delete-all', async () => {
    expect(backupFileName('2026-12-16')).toBe('trade-journal-backup-2026-12-16.json');
    await deleteAllData(db);
    expect(await db.fills.count()).toBe(0);
    expect(await db.grades.count()).toBe(DEFAULT_GRADES.length); // defaults seeded again
  });
});
