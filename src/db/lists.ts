/**
 * User-managed lists: playbooks, level names, expense categories and grades.
 *
 * Trades refer to these by id, so renaming something updates every trade automatically.
 * Playbooks, level names and expense categories are *archived* rather than deleted: old trades keep showing
 * them, but they're hidden from pickers.
 */
import { newBase, nowIso } from '../domain/ids';
import { UNGROUPED_LEVEL_COLOR } from '../domain/levelGroups';
import type { ChecklistItem } from '../domain/types';
import type { JournalDB } from './schema';

export type NamedListTable = 'playbooks' | 'levelNames' | 'expenseCategories';

/**
 * Create a playbook, level name or expense category. If one with the same name (ignoring case) exists,
 * that one is returned instead (and un-archived), so you never get duplicates.
 */
export async function createNamed(db: JournalDB, table: NamedListTable, rawName: string): Promise<string> {
  const name = rawName.trim();
  if (!name) throw new Error('Name cannot be empty.');
  const existing = (await db[table].toArray()).find((x) => !x.deleted && x.name.toLowerCase() === name.toLowerCase());
  if (existing) {
    if (existing.archived) await db[table].update(existing.id, { archived: false, updatedAt: nowIso() });
    return existing.id;
  }
  const base = { ...newBase(), name, archived: false };
  if (table === 'playbooks') await db.playbooks.add({ ...base, description: '', checklist: [] });
  else if (table === 'levelNames') await db.levelNames.add({ ...base, groupId: null, color: UNGROUPED_LEVEL_COLOR });
  else await db[table].add(base);
  return base.id;
}

export async function renameNamed(db: JournalDB, table: NamedListTable, id: string, rawName: string): Promise<void> {
  const name = rawName.trim();
  if (!name) throw new Error('Name cannot be empty.');
  const clash = (await db[table].toArray()).find(
    (x) => !x.deleted && x.id !== id && x.name.toLowerCase() === name.toLowerCase(),
  );
  if (clash) throw new Error(`"${clash.name}" already exists.`);
  await db[table].update(id, { name, updatedAt: nowIso() });
}

export async function setArchived(db: JournalDB, table: NamedListTable, id: string, archived: boolean): Promise<void> {
  await db[table].update(id, { archived, updatedAt: nowIso() });
}

// ---------- playbooks ----------

/** Save a playbook's description. */
export async function setPlaybookDescription(db: JournalDB, id: string, description: string): Promise<void> {
  await db.playbooks.update(id, { description, updatedAt: nowIso() });
}

/** Change a playbook's checklist, applying `change` to the latest saved list so quick edits can't undo each other. */
export async function changePlaybookChecklist(db: JournalDB, id: string, change: (list: ChecklistItem[]) => ChecklistItem[]): Promise<void> {
  await db.transaction('rw', db.playbooks, async () => {
    const playbook = await db.playbooks.get(id);
    if (!playbook) return;
    await db.playbooks.put({ ...playbook, checklist: change(playbook.checklist), updatedAt: nowIso() });
  });
}

// ---------- grades ----------

export async function addGrade(db: JournalDB, rawLabel: string): Promise<string> {
  const label = rawLabel.trim();
  if (!label) throw new Error('Grade cannot be empty.');
  const grades = (await db.grades.toArray()).filter((g) => !g.deleted);
  if (grades.some((g) => g.label === label)) throw new Error(`Grade "${label}" already exists.`);
  const record = { ...newBase(), label, sortOrder: Math.max(-1, ...grades.map((g) => g.sortOrder)) + 1 };
  await db.grades.add(record);
  return record.id;
}

export async function renameGrade(db: JournalDB, id: string, rawLabel: string): Promise<void> {
  const label = rawLabel.trim();
  if (!label) throw new Error('Grade cannot be empty.');
  const clash = (await db.grades.toArray()).find((g) => !g.deleted && g.id !== id && g.label === label);
  if (clash) throw new Error(`Grade "${label}" already exists.`);
  await db.grades.update(id, { label, updatedAt: nowIso() });
}

/** Move a grade one place up (-1, better) or down (+1, worse) in the scale. */
export async function moveGrade(db: JournalDB, id: string, direction: -1 | 1): Promise<void> {
  await db.transaction('rw', db.grades, async () => {
    const grades = (await db.grades.orderBy('sortOrder').toArray()).filter((g) => !g.deleted);
    const i = grades.findIndex((g) => g.id === id);
    const j = i + direction;
    if (i < 0 || j < 0 || j >= grades.length) return;
    [grades[i], grades[j]] = [grades[j], grades[i]];
    // Renumber 0..n-1 so the order is always clean.
    const now = nowIso();
    await db.grades.bulkPut(grades.map((g, index) => (g.sortOrder === index ? g : { ...g, sortOrder: index, updatedAt: now })));
  });
}

/** How many (non-deleted) journal entries use this grade. */
export async function gradeUsage(db: JournalDB, id: string): Promise<number> {
  return (await db.tradeJournals.where('gradeId').equals(id).toArray()).filter((j) => !j.deleted).length;
}

/** Remove a grade. Refused while any trade uses it, so no trade silently loses its grade. */
export async function deleteGrade(db: JournalDB, id: string): Promise<void> {
  const used = await gradeUsage(db, id);
  if (used > 0) throw new Error(`This grade is used by ${used} trade(s).`);
  await db.grades.update(id, { deleted: true, updatedAt: nowIso() });
}
