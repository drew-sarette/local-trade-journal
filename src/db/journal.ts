/**
 * Reading and saving trade journal entries.
 * A journal entry has the same id as its trade and is created on the first edit.
 */
import { newBase, nowIso } from '../domain/ids';
import type { ChecklistItem, TradeJournal } from '../domain/types';
import type { JournalDB } from './schema';

/** The user-editable part of a journal entry. */
export type JournalFields = Omit<TradeJournal, 'id' | 'createdAt' | 'updatedAt' | 'deleted'>;

/** The fields typed or picked when reviewing a trade (the rest are set by the app). */
export type ReviewFields = Pick<
  JournalFields,
  'playbookId' | 'gradeId' | 'checklist' | 'stopPrice' | 'maePoints' | 'mfePoints' | 'tagIds' | 'levelNameIds' | 'notes'
>;

export const EMPTY_JOURNAL: JournalFields = {
  playbookId: null,
  gradeId: null,
  levelNameIds: [],
  tagIds: [],
  notes: '',
  stopPrice: null,
  maePoints: null,
  mfePoints: null,
  excursionSource: null,
  excursionBarSeconds: null,
  reviewedAt: null,
  checklist: [],
  checklistSnapshot: null,
};

/** Save some journal fields for a trade, creating the entry if needed. */
export async function updateJournal(db: JournalDB, tradeId: string, patch: Partial<JournalFields>): Promise<void> {
  await db.transaction('rw', db.tradeJournals, async () => {
    const existing = await db.tradeJournals.get(tradeId);
    if (existing) {
      // A deleted entry (its trade was deleted, then re-imported) starts over empty.
      const base = existing.deleted ? { ...existing, ...EMPTY_JOURNAL } : existing;
      await db.tradeJournals.put({ ...base, ...patch, deleted: false, updatedAt: nowIso() });
    } else {
      await db.tradeJournals.add({ ...newBase(tradeId), ...EMPTY_JOURNAL, ...patch });
    }
  });
}

/**
 * The playbook checklist to save as a trade's snapshot (see domain/process.ts): its playbook's
 * checklist as it is now, or null when the trade has no playbook.
 */
async function snapshotFor(db: JournalDB, journal: TradeJournal | undefined): Promise<ChecklistItem[] | null> {
  if (!journal || journal.deleted || !journal.playbookId) return null;
  const playbook = await db.playbooks.get(journal.playbookId);
  return playbook ? playbook.checklist.map(({ id, label }) => ({ id, label })) : null;
}

/**
 * Tick or untick one item of the playbook checklist on a trade, and save the playbook's
 * checklist as the trade's snapshot. Reads the latest ticks in the same transaction, so two
 * quick clicks can't undo each other.
 */
export async function setTradeChecklistItem(db: JournalDB, tradeId: string, item: ChecklistItem, checked: boolean): Promise<void> {
  await db.transaction('rw', db.tradeJournals, db.playbooks, async () => {
    const existing = await db.tradeJournals.get(tradeId);
    const current = existing && !existing.deleted ? existing.checklist : [];
    const rest = current.filter((c) => c.id !== item.id);
    await updateJournal(db, tradeId, {
      checklist: checked ? [...rest, { id: item.id, label: item.label }] : rest,
      checklistSnapshot: await snapshotFor(db, existing),
    });
  });
}

/** Tick or untick a trade's Reviewed box; reviewing saves its playbook's checklist as the snapshot. */
export async function setTradeReviewed(db: JournalDB, tradeId: string, reviewed: boolean): Promise<void> {
  await db.transaction('rw', db.tradeJournals, db.playbooks, async () => {
    const existing = await db.tradeJournals.get(tradeId);
    await updateJournal(db, tradeId, reviewed ? { reviewedAt: nowIso(), checklistSnapshot: await snapshotFor(db, existing) } : { reviewedAt: null });
  });
}

/** Change a trade's playbook. The ticks and snapshot belong to the old playbook, so they are cleared. */
export async function setTradePlaybook(db: JournalDB, tradeId: string, playbookId: string | null): Promise<void> {
  await updateJournal(db, tradeId, { playbookId, checklist: [], checklistSnapshot: null });
}

/**
 * Set MAE/MFE by hand (points per contract, >= 0). Marks the values as "manual",
 * or clears the source when both are emptied.
 */
export async function setManualExcursion(
  db: JournalDB,
  tradeId: string,
  values: { maePoints?: number | null; mfePoints?: number | null },
): Promise<void> {
  const existing = await db.tradeJournals.get(tradeId);
  const mae = values.maePoints !== undefined ? values.maePoints : (existing?.maePoints ?? null);
  const mfe = values.mfePoints !== undefined ? values.mfePoints : (existing?.mfePoints ?? null);
  for (const v of [mae, mfe]) {
    if (v !== null && (!Number.isFinite(v) || v < 0)) throw new Error('MAE/MFE must be zero or positive.');
  }
  await updateJournal(db, tradeId, {
    maePoints: mae,
    mfePoints: mfe,
    excursionSource: mae === null && mfe === null ? null : 'manual',
    excursionBarSeconds: null,
  });
}

/** Set the level names a trade was taken at. */
export async function setTradeLevels(db: JournalDB, tradeId: string, levelNameIds: string[]): Promise<void> {
  await updateJournal(db, tradeId, { levelNameIds: [...new Set(levelNameIds)] });
}
