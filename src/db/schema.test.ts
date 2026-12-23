import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { upgradeFileTables } from './fileUpgrade';
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_GRADES, JournalDB, SCHEMA_VERSION } from './schema';
import { dayTagIdFor, seedIdFor } from '../domain/ids';
import { DEFAULT_LEVEL_GROUPS } from '../domain/levelGroups';
import { checkBackup, exportDatabase } from './backup';
import { getSetting } from './settings';

describe('schema', () => {
  it('a database from before version 4 is emptied and reseeded, without the old tables', async () => {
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
    expect(await db.grades.count()).toBe(DEFAULT_GRADES.length); // the defaults are back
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
  it('a version 4 database keeps its data, with its tags sorted into trade and day tags', async () => {
    const name = `upgrade-v4-${Math.random()}`;
    const v4 = new Dexie(name);
    v4.version(4).stores({ tradeJournals: 'id, playbookId, gradeId, *tagIds', days: 'id, &date, *tagIds', tags: 'id, name, categoryId', settings: 'id, &key' });
    const base = { createdAt: 'c', updatedAt: 'u', deleted: false };
    await v4.table('tags').bulkAdd(['fomo', 'tired', 'news'].map((id) => ({ ...base, id, name: id, categoryId: null, color: '#000' })));
    await v4.table('tradeJournals').add({ ...base, id: 't1', tagIds: ['fomo', 'news'] });
    await v4.table('days').add({ ...base, id: 'd1', date: '2026-12-10', tagIds: ['tired', 'news'] });
    await v4.table('settings').add({ ...base, id: 's1', key: 'schemaVersion', value: 4 });
    v4.close();

    const db = new JournalDB(name);
    await db.open();
    expect(db.verno).toBe(SCHEMA_VERSION);
    expect((await db.tags.get('fomo'))?.kind).toBe('trade');
    expect((await db.tags.get('tired'))?.kind).toBe('day');
    expect((await db.tags.get('news'))?.kind).toBe('trade');
    expect((await db.tags.get(dayTagIdFor('news')))?.kind).toBe('day');
    expect((await db.days.get('d1'))?.tagIds).toEqual(['tired', dayTagIdFor('news')]);
    expect((await db.tradeJournals.get('t1'))?.tagIds).toEqual(['fomo', 'news']);
    expect(await getSetting(db, 'schemaVersion')).toBe(SCHEMA_VERSION);
    await db.delete();
  });

  it('a version 4 backup is read with its tags sorted', async () => {
    const db = new JournalDB(`backup-v4-${Math.random()}`);
    await db.open();
    const file = await exportDatabase(db);
    const base = { createdAt: 'c', updatedAt: 'u', deleted: false };
    file.schemaVersion = 4;
    file.tables.tags = [{ ...base, id: 'tired', name: 'tired', categoryId: null, color: '#000' }];
    file.tables.days = [{ ...base, id: 'd1', date: '2026-12-10', tagIds: ['tired'] }];
    const check = checkBackup(db, JSON.stringify(file));
    expect(check.backup.schemaVersion).toBe(SCHEMA_VERSION);
    expect(check.backup.tables.tags[0]).toMatchObject({ id: 'tired', kind: 'day' });
    expect(() => checkBackup(db, JSON.stringify({ ...file, schemaVersion: 3 }))).toThrow('older version');
    await db.delete();
  });
  it('a version 5 database gets the expense tables, with the default categories', async () => {
    const name = `upgrade-v5-${Math.random()}`;
    const v5 = new Dexie(name);
    v5.version(5).stores({ tags: 'id, name, categoryId', settings: 'id, &key' });
    await v5.table('tags').add({ id: 'fomo', name: 'fomo', kind: 'trade', categoryId: null, color: '#000', deleted: false });
    v5.close();

    const db = new JournalDB(name);
    await db.open();
    expect(await db.tags.count()).toBe(1); // data kept
    expect(await db.expenses.count()).toBe(0);
    expect(await db.expenseCategories.count()).toBe(DEFAULT_EXPENSE_CATEGORIES.length);
    await db.delete();
  });

  it('a version 5 backup or sync file gets the default expense categories', () => {
    const out = upgradeFileTables<Record<string, Record<string, unknown>[]>>({ tags: [] }, 5);
    expect(out.expenses).toEqual([]);
    expect(out.expenseCategories).toHaveLength(DEFAULT_EXPENSE_CATEGORIES.length);
    const own = [{ id: 'mine', name: 'Mine' }];
    expect(upgradeFileTables({ expenseCategories: own }, 6).expenseCategories).toEqual(own);
  });
  it('a version 7 database: archived levels are deleted, and duplicate names merged', async () => {
    const name = `upgrade-v7-${Math.random()}`;
    const v7 = new Dexie(name);
    v7.version(7).stores({ levelNames: 'id, name, groupId', tradeJournals: 'id', settings: 'id, &key' });
    const base = { updatedAt: 'u', deleted: false, groupId: null, color: '#000000' };
    await v7.table('levelNames').bulkAdd([
      { ...base, id: 'arch', name: 'Weekly Band', archived: true, createdAt: '2026-01-01' },
      { ...base, id: 'a', name: 'Round', archived: false, createdAt: '2026-01-01' },
      { ...base, id: 'b', name: 'round', archived: true, createdAt: '2026-02-01' },
    ]);
    await v7.table('tradeJournals').add({ id: 't', levelNameIds: ['arch', 'b'], tagIds: [], updatedAt: 'u', deleted: false });
    v7.close();

    const db = new JournalDB(name);
    await db.open();
    expect(await db.levelNames.get('arch')).toMatchObject({ deleted: true });
    expect(await db.levelNames.get('arch')).not.toHaveProperty('archived');
    expect(await db.levelNames.get('a')).toMatchObject({ deleted: false });
    expect(await db.levelNames.get('b')).toMatchObject({ deleted: true });
    // 'b' was archived (so deleted), not a duplicate on the list: the trade keeps it.
    expect((await db.tradeJournals.get('t'))?.levelNameIds).toEqual(['arch', 'b']);
    await db.delete();
  });
  it('a version 8 database: archived playbooks and categories are deleted, and duplicates merged', async () => {
    const name = `upgrade-v8-${Math.random()}`;
    const v8 = new Dexie(name);
    v8.version(8).stores({ playbooks: 'id, name', expenseCategories: 'id, name', expenses: 'id, date, categoryId', tradeJournals: 'id', settings: 'id, &key' });
    const base = { updatedAt: 'u', deleted: false, createdAt: '2026-01-01' };
    await v8.table('playbooks').bulkAdd([
      { ...base, id: 'old', name: 'Fade', archived: true, description: '', checklist: [] },
      { ...base, id: 'orb', name: 'ORB', archived: false, description: '', checklist: [] },
    ]);
    await v8.table('expenseCategories').bulkAdd([
      { ...base, id: 'c1', name: 'Data', archived: false },
      { ...base, id: 'c2', name: 'data', archived: false, createdAt: '2026-02-01' },
    ]);
    await v8.table('expenses').add({ ...base, id: 'e', date: '2026-12-01', amount: 5, categoryId: 'c2', description: '' });
    await v8.table('tradeJournals').add({ ...base, id: 't', playbookId: 'old', levelNameIds: [], tagIds: [] });
    v8.close();

    const db = new JournalDB(name);
    await db.open();
    expect(await db.playbooks.get('old')).toMatchObject({ deleted: true });
    expect(await db.playbooks.get('orb')).not.toHaveProperty('archived');
    expect((await db.tradeJournals.get('t'))?.playbookId).toBe('old');
    expect((await db.expenseCategories.get('c2'))?.deleted).toBe(true);
    expect((await db.expenses.get('e'))?.categoryId).toBe('c1');
    await db.delete();
  });
  it('a version 7 file: duplicate level names are merged and trades follow', () => {
    const base = { updatedAt: 'u', deleted: false, archived: false };
    const out = upgradeFileTables<Record<string, Record<string, unknown>[]>>(
      {
        levelNames: [
          { ...base, id: 'a', name: 'POC', createdAt: '2026-01-01' },
          { ...base, id: 'b', name: 'poc', createdAt: '2026-02-01' },
        ],
        tradeJournals: [{ id: 't', levelNameIds: ['b'], updatedAt: 'u' }],
      },
      7,
    );
    expect(out.levelNames.map((l) => [l.id, l.deleted, 'archived' in l])).toEqual([
      ['a', false, false],
      ['b', true, false],
    ]);
    expect(out.tradeJournals[0].levelNameIds).toEqual(['a']);
  });
  it('a version 6 database gets level groups, its levels sorted into them', async () => {
    const name = `upgrade-v6-${Math.random()}`;
    const v6 = new Dexie(name);
    v6.version(6).stores({ levelNames: 'id, name', settings: 'id, &key' });
    const base = { createdAt: 'c', updatedAt: 'u', deleted: false, archived: false };
    await v6.table('levelNames').bulkAdd([
      { ...base, id: 'l1', name: 'PDH' },
      { ...base, id: 'l2', name: 'Round number' },
    ]);
    v6.close();

    const db = new JournalDB(name);
    await db.open();
    expect(await db.levelGroups.count()).toBe(DEFAULT_LEVEL_GROUPS.length);
    expect((await db.levelNames.get('l1'))?.groupId).toBe(seedIdFor('levelGroups', 'Prior day'));
    expect((await db.levelNames.get('l2'))?.groupId).toBeNull();
    expect((await db.levelNames.where('groupId').equals(seedIdFor('levelGroups', 'Initial balance')).toArray()).map((l) => l.name).sort()).toEqual(['IB-1.5', 'IB-2', 'IB1.5', 'IB2', 'IBH', 'IBL', 'IBM']);
    await db.delete();
  });
});
