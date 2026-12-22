import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { JournalDB, SCHEMA_VERSION } from './schema';
import { getSetting } from './settings';

describe('schema', () => {
  it('a database from before version 3 is emptied and reseeded, without the old tables', async () => {
    const name = `upgrade-${Math.random()}`;

    // A database as version 2 of the app left it, with some data in it.
    const v2 = new Dexie(name);
    v2.version(2).stores({
      fills: 'id, &externalId, [account+symbol], time, importBatchId',
      dayLevels: 'id, date, levelNameId',
      grades: 'id, sortOrder',
      settings: 'id, &key',
    });
    await v2.table('fills').add({ id: 'f1', externalId: 'x1', account: 'A', symbol: 'NQZ6', time: 't', importBatchId: 'b' });
    await v2.table('dayLevels').add({ id: 'l1', date: '2026-12-08', levelNameId: 'n' });
    await v2.table('settings').add({ id: 's1', key: 'schemaVersion', value: 2, deleted: false });
    v2.close();

    const db = new JournalDB(name);
    await db.open();
    expect(db.verno).toBe(SCHEMA_VERSION);
    expect(db.tables.map((t) => t.name)).not.toContain('dayLevels');
    expect(await db.fills.count()).toBe(0);
    expect(await db.grades.count()).toBe(6); // the defaults are back
    expect(await getSetting(db, 'schemaVersion')).toBe(SCHEMA_VERSION);
    await db.delete();
  });

  it('a new database starts with the defaults', async () => {
    const db = new JournalDB(`new-${Math.random()}`);
    await db.open();
    expect(await db.levelNames.count()).toBeGreaterThan(0);
    expect(await getSetting(db, 'schemaVersion')).toBe(SCHEMA_VERSION);
    await db.delete();
  });
});
