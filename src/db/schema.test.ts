import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { JournalDB, SCHEMA_VERSION } from './schema';
import { getSetting } from './settings';

describe('schema upgrades', () => {
  it('v1 → v2 removes the price bars table and keeps everything else', async () => {
    const name = `upgrade-${Math.random()}`;

    // Create a database exactly as version 1 of the app did, with some data in it.
    const v1 = new Dexie(name);
    v1.version(1).stores({
      fills: 'id, &externalId, [account+symbol], time, importBatchId',
      priceBars: 'id, [root+time]',
      settings: 'id, &key',
    });
    await v1.table('fills').add({ id: 'f1', externalId: 'x1', account: 'A', symbol: 'NQZ6', time: 't', importBatchId: 'b' });
    await v1.table('priceBars').add({ id: 'b1', root: 'NQ', time: 't' });
    await v1.table('settings').add({ id: 's1', key: 'schemaVersion', value: 1, deleted: false });
    v1.close();

    // Opening it with the current app upgrades it.
    const db = new JournalDB(name);
    await db.open();
    expect(db.verno).toBe(SCHEMA_VERSION);
    expect(db.tables.map((t) => t.name)).not.toContain('priceBars');
    expect(await db.fills.get('f1')).toMatchObject({ externalId: 'x1' });
    expect(await getSetting(db, 'schemaVersion')).toBe(2);
    await db.delete();
  });
});
