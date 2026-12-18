/**
 * User-managed lists: setups (playbooks), level names, grades, and each day's key levels.
 *
 * Trades refer to these by id, so renaming something updates every trade automatically.
 * Setups and level names are *archived* rather than deleted: old trades keep showing
 * them, but they're hidden from pickers.
 */
import { newBase, nowIso } from '../domain/ids';
import type { ChecklistItem, DayLevel } from '../domain/types';
import type { JournalDB } from './schema';

export type NamedListTable = 'setups' | 'levelNames';

/**
 * Create a setup or level name. If one with the same name (ignoring case) exists,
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
  const record = { ...newBase(), name, archived: false };
  await db[table].add(record);
  return record.id;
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
  await db.setups.update(id, { description, updatedAt: nowIso() });
}

/** Change a playbook's checklist, applying `change` to the latest saved list so quick edits can't undo each other. */
export async function changePlaybookChecklist(db: JournalDB, id: string, change: (list: ChecklistItem[]) => ChecklistItem[]): Promise<void> {
  await db.transaction('rw', db.setups, async () => {
    const playbook = await db.setups.get(id);
    if (!playbook) return;
    await db.setups.put({ ...playbook, checklist: change(playbook.checklist ?? []), updatedAt: nowIso() });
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

// ---------- day levels ----------

/** Add a level to a day. If the day already has a level with this name, that one is returned. */
export async function addDayLevel(db: JournalDB, date: string, levelNameId: string): Promise<string> {
  const existing = (await db.dayLevels.where('date').equals(date).toArray()).find(
    (l) => !l.deleted && l.levelNameId === levelNameId,
  );
  if (existing) return existing.id;
  const record: DayLevel = { ...newBase(), date, levelNameId };
  await db.dayLevels.add(record);
  return record.id;
}

/** Soft-delete a level and unlink it from any trades that selected it. */
export async function deleteDayLevel(db: JournalDB, id: string): Promise<void> {
  await db.transaction('rw', db.dayLevels, db.tradeJournals, async () => {
    const now = nowIso();
    await db.dayLevels.update(id, { deleted: true, updatedAt: now });
    const journals = await db.tradeJournals.where('levelIds').equals(id).toArray();
    await db.tradeJournals.bulkPut(journals.map((j) => ({ ...j, levelIds: j.levelIds.filter((l) => l !== id), updatedAt: now })));
  });
}
