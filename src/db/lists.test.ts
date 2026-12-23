import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setTradeLevels, updateJournal } from './journal';
import {
  changePlaybookChecklist,
  setPlaybookDescription,
  addGrade,
  createNamed,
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

describe('playbooks / level names', () => {
  it('creating an existing name (any case) returns it and un-archives it', async () => {
    const id = await createNamed(db, 'playbooks', 'Opening drive');
    await setArchived(db, 'playbooks', id, true);
    expect(await createNamed(db, 'playbooks', '  opening DRIVE ')).toBe(id);
    expect(await db.playbooks.get(id)).toMatchObject({ name: 'Opening drive', archived: false });
    expect(await db.playbooks.count()).toBe(1);
  });

  it('rename refuses duplicates and empty names', async () => {
    const a = await createNamed(db, 'playbooks', 'A');
    await createNamed(db, 'playbooks', 'B');
    await expect(renameNamed(db, 'playbooks', a, 'b')).rejects.toThrow('already exists');
    await expect(renameNamed(db, 'playbooks', a, '  ')).rejects.toThrow();
    await renameNamed(db, 'playbooks', a, 'A2');
    expect((await db.playbooks.get(a))?.name).toBe('A2');
  });

  it('level names are seeded and can be extended', async () => {
    const pdh = (await db.levelNames.toArray()).find((l) => l.name === 'pdH')!;
    expect(await createNamed(db, 'levelNames', 'PDH')).toBe(pdh.id);
    await createNamed(db, 'levelNames', 'IB high');
    expect((await db.levelNames.toArray()).map((l) => l.name)).toContain('IB high');
  });
});

describe('playbooks', () => {
  it('saves a description and a checklist, and two quick checklist edits both stick', async () => {
    const id = await createNamed(db, 'playbooks', 'ORB');
    await setPlaybookDescription(db, id, 'Break of the first 15 minutes.');
    await Promise.all([
      changePlaybookChecklist(db, id, (list) => [...list, { id: 'a', label: 'Volume on the break' }]),
      changePlaybookChecklist(db, id, (list) => [...list, { id: 'b', label: 'Stop under the range' }]),
    ]);
    const playbook = await db.playbooks.get(id);
    expect(playbook?.description).toBe('Break of the first 15 minutes.');
    expect(playbook?.checklist?.map((x) => x.id).sort()).toEqual(['a', 'b']);
  });
});

describe('grades', () => {
  const labels = async () => (await db.grades.orderBy('sortOrder').toArray()).filter((g) => !g.deleted).map((g) => g.label);

  it('adds at the end and reorders', async () => {
    await addGrade(db, 'A++');
    expect(await labels()).toEqual(['A+', 'A', 'B+', 'B', 'C+', 'C', 'F', 'A++']);
    const app = (await db.grades.toArray()).find((g) => g.label === 'A++')!;
    for (let i = 0; i < 7; i++) await moveGrade(db, app.id, -1);
    await moveGrade(db, app.id, -1); // already first: no-op
    expect(await labels()).toEqual(['A++', 'A+', 'A', 'B+', 'B', 'C+', 'C', 'F']);
  });

  it('cannot delete a grade that is in use', async () => {
    const d = (await db.grades.toArray()).find((g) => g.label === 'C+')!;
    await updateJournal(db, 'trade-1', { gradeId: d.id });
    await expect(deleteGrade(db, d.id)).rejects.toThrow('used by 1 trade');
    await updateJournal(db, 'trade-1', { gradeId: null });
    await deleteGrade(db, d.id);
    expect(await labels()).toEqual(['A+', 'A', 'B+', 'B', 'C', 'F']);
  });
});

describe('trade levels', () => {
  it('a trade names its levels, each once', async () => {
    const names = await db.levelNames.toArray();
    const pdh = names.find((l) => l.name === 'pdH')!.id;
    const vwap = names.find((l) => l.name === 'gVWAP')!.id;
    await setTradeLevels(db, 't', [pdh, vwap, pdh]);
    expect(await db.tradeJournals.get('t')).toMatchObject({ levelNameIds: [pdh, vwap] });
  });
});
