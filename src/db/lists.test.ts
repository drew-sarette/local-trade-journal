import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { updateJournal } from './journal';
import {
  changePlaybookChecklist,
  setPlaybookDescription,
  addDayLevel,
  addGrade,
  createNamed,
  deleteDayLevel,
  deleteGrade,
  moveGrade,
  renameNamed,
  setArchived,
} from './lists';
import { JournalDB } from './schema';

let db: JournalDB;
beforeEach(async () => {
  db = new JournalDB(`test-${Math.random()}`);
  await db.open();
});
afterEach(() => db.delete());

describe('setups / level names', () => {
  it('creating an existing name (any case) returns it and un-archives it', async () => {
    const id = await createNamed(db, 'setups', 'Opening drive');
    await setArchived(db, 'setups', id, true);
    expect(await createNamed(db, 'setups', '  opening DRIVE ')).toBe(id);
    expect(await db.setups.get(id)).toMatchObject({ name: 'Opening drive', archived: false });
    expect(await db.setups.count()).toBe(1);
  });

  it('rename refuses duplicates and empty names', async () => {
    const a = await createNamed(db, 'setups', 'A');
    await createNamed(db, 'setups', 'B');
    await expect(renameNamed(db, 'setups', a, 'b')).rejects.toThrow('already exists');
    await expect(renameNamed(db, 'setups', a, '  ')).rejects.toThrow();
    await renameNamed(db, 'setups', a, 'A2');
    expect((await db.setups.get(a))?.name).toBe('A2');
  });

  it('level names are seeded and can be extended', async () => {
    const pdh = (await db.levelNames.toArray()).find((l) => l.name === 'PDH')!;
    expect(await createNamed(db, 'levelNames', 'pdh')).toBe(pdh.id);
    await createNamed(db, 'levelNames', 'IB high');
    expect((await db.levelNames.toArray()).map((l) => l.name)).toContain('IB high');
  });
});

describe('playbooks', () => {
  it('saves a description and a checklist, and two quick checklist edits both stick', async () => {
    const id = await createNamed(db, 'setups', 'ORB');
    await setPlaybookDescription(db, id, 'Break of the first 15 minutes.');
    await Promise.all([
      changePlaybookChecklist(db, id, (list) => [...list, { id: 'a', label: 'Volume on the break' }]),
      changePlaybookChecklist(db, id, (list) => [...list, { id: 'b', label: 'Stop under the range' }]),
    ]);
    const playbook = await db.setups.get(id);
    expect(playbook?.description).toBe('Break of the first 15 minutes.');
    expect(playbook?.checklist?.map((x) => x.id).sort()).toEqual(['a', 'b']);
  });
});

describe('grades', () => {
  const labels = async () => (await db.grades.orderBy('sortOrder').toArray()).filter((g) => !g.deleted).map((g) => g.label);

  it('adds at the end and reorders', async () => {
    await addGrade(db, 'A++');
    expect(await labels()).toEqual(['A+', 'A', 'B', 'C', 'D', 'F', 'A++']);
    const app = (await db.grades.toArray()).find((g) => g.label === 'A++')!;
    for (let i = 0; i < 6; i++) await moveGrade(db, app.id, -1);
    await moveGrade(db, app.id, -1); // already first: no-op
    expect(await labels()).toEqual(['A++', 'A+', 'A', 'B', 'C', 'D', 'F']);
  });

  it('cannot delete a grade that is in use', async () => {
    const d = (await db.grades.toArray()).find((g) => g.label === 'D')!;
    await updateJournal(db, 'trade-1', { gradeId: d.id });
    await expect(deleteGrade(db, d.id)).rejects.toThrow('used by 1 trade');
    await updateJournal(db, 'trade-1', { gradeId: null });
    await deleteGrade(db, d.id);
    expect(await labels()).toEqual(['A+', 'A', 'B', 'C', 'F']);
  });
});

describe('day levels', () => {
  it('one level per name per day', async () => {
    const vwap = (await db.levelNames.toArray()).find((l) => l.name === 'VWAP')!;
    const a = await addDayLevel(db, '2026-12-08', vwap.id);
    expect(await addDayLevel(db, '2026-12-08', vwap.id)).toBe(a);
    expect(await addDayLevel(db, '2026-12-09', vwap.id)).not.toBe(a);
  });

  it('deleting a level unlinks it from trades', async () => {
    const names = await db.levelNames.toArray();
    const lvl = await addDayLevel(db, '2026-12-08', names.find((l) => l.name === 'PDH')!.id);
    const keep = await addDayLevel(db, '2026-12-08', names.find((l) => l.name === 'VWAP')!.id);
    await updateJournal(db, 't', { levelIds: [lvl, keep] });
    await deleteDayLevel(db, lvl);
    expect((await db.tradeJournals.get('t'))?.levelIds).toEqual([keep]);
    expect((await db.dayLevels.get(lvl))?.deleted).toBe(true);
  });
});
