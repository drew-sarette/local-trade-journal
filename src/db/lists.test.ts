import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setTradeLevels, updateJournal } from './journal';
import {
  changePlaybookChecklist,
  setPlaybookDescription,
  addGrade,
  createNamed,
  moveGrade,
  deleteNamed,
  namedUsage,
  removeDuplicateNames,
  renameNamed,
} from './lists';
import { seedIdFor } from '../domain/ids';
import { JournalDB } from './schema';

let db: JournalDB;
beforeEach(async () => {
  db = new JournalDB(`test-${Math.random()}`);
  await db.open();
});
afterEach(() => db.delete());

describe('named lists (levels, playbooks, expense categories)', () => {
  it('creating an existing name (any case) returns it', async () => {
    const id = await createNamed(db, 'playbooks', 'Opening drive');
    expect(await createNamed(db, 'playbooks', '  opening DRIVE ')).toBe(id);
    expect(await db.playbooks.count()).toBe(1);
  });

  it('a deleted playbook stays on its trades, and adding its name again brings it back', async () => {
    const id = await createNamed(db, 'playbooks', 'Opening drive');
    await updateJournal(db, 't', { playbookId: id });
    expect(await namedUsage(db, 'playbooks', id)).toBe(1);
    await deleteNamed(db, 'playbooks', id);
    expect((await db.playbooks.get(id))?.deleted).toBe(true);
    expect((await db.tradeJournals.get('t'))?.playbookId).toBe(id);
    // The name is free while it's deleted…
    await expect(renameNamed(db, 'playbooks', await createNamed(db, 'playbooks', 'Other'), 'x')).resolves.toBeUndefined();
    // …and adding it again brings the same playbook back, as typed now.
    expect(await createNamed(db, 'playbooks', 'OPENING drive')).toBe(id);
    expect(await db.playbooks.get(id)).toMatchObject({ name: 'OPENING drive', deleted: false });
  });

  it('a deleted expense category stays on its expenses', async () => {
    const id = await createNamed(db, 'expenseCategories', 'Charting');
    await db.expenses.add({ id: 'e', createdAt: '', updatedAt: '', deleted: false, date: '2026-12-01', amount: 30, categoryId: id, description: '' });
    expect(await namedUsage(db, 'expenseCategories', id)).toBe(1);
    await deleteNamed(db, 'expenseCategories', id);
    expect((await db.expenses.get('e'))?.categoryId).toBe(id);
  });

  it('duplicate names are merged into the first created, in every list, and what pointed to them follows', async () => {
    const later = '2030-01-01T00:00:00.000Z';
    const base = { createdAt: later, updatedAt: later, deleted: false };
    const first = await createNamed(db, 'playbooks', 'ORB');
    await db.playbooks.add({ ...base, id: 'dupP', name: 'orb', description: '', checklist: [] });
    await db.levelNames.add({ ...base, id: 'dupL', name: 'PDH', groupId: null, color: '#000000' });
    const cat = await createNamed(db, 'expenseCategories', 'Data');
    await db.expenseCategories.add({ ...base, id: 'dupC', name: 'data' });
    await db.expenses.add({ ...base, id: 'e', date: '2026-12-01', amount: 30, categoryId: 'dupC', description: '' });
    await updateJournal(db, 't', { playbookId: 'dupP' });
    await setTradeLevels(db, 't', ['dupL']);

    expect(await removeDuplicateNames(db)).toBe(3);
    expect(await db.tradeJournals.get('t')).toMatchObject({ playbookId: first, levelNameIds: [seedIdFor('levelNames', 'pdH')] });
    expect((await db.expenses.get('e'))?.categoryId).toBe(cat);
    expect((await db.playbooks.get('dupP'))?.deleted).toBe(true);
    expect(await removeDuplicateNames(db)).toBe(0);
  });

  it('rename refuses duplicates and empty names', async () => {
    const a = await createNamed(db, 'playbooks', 'A');
    await createNamed(db, 'playbooks', 'B');
    await expect(renameNamed(db, 'playbooks', a, 'b')).rejects.toThrow('already exists');
    await expect(renameNamed(db, 'playbooks', a, '  ')).rejects.toThrow();
    await renameNamed(db, 'playbooks', a, 'A2');
    expect((await db.playbooks.get(a))?.name).toBe('A2');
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

  it('a deleted grade stays on its trades, and adding it again brings it back at the bottom', async () => {
    const c = (await db.grades.toArray()).find((g) => g.label === 'C+')!;
    await updateJournal(db, 'trade-1', { gradeId: c.id });
    expect(await namedUsage(db, 'grades', c.id)).toBe(1);
    await deleteNamed(db, 'grades', c.id);
    expect(await labels()).toEqual(['A+', 'A', 'B+', 'B', 'C', 'F']);
    expect((await db.tradeJournals.get('trade-1'))?.gradeId).toBe(c.id);
    await expect(addGrade(db, 'a')).rejects.toThrow('already exists');
    expect(await addGrade(db, 'c+')).toBe(c.id);
    expect(await labels()).toEqual(['A+', 'A', 'B+', 'B', 'C', 'F', 'c+']);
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
