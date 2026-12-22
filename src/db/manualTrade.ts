/**
 * Logging a trade by hand, without an import. The trade is saved as two fills (an entry and
 * an exit) with source "manual", then trades are rebuilt from all fills, so P&L, fees, stats,
 * sync and deleting work exactly as for imported trades. Its journal entry (playbook, grade,
 * stop, notes…) can be saved with it, in the same transaction.
 */
import { symbolToRoot } from '../domain/contracts';
import { fillIdFor, newBase, nowIso, randomId } from '../domain/ids';
import { zonedToUtc } from '../domain/time';
import type { ChecklistItem, Direction, Fill } from '../domain/types';
import { regroupAllTrades } from './importService';
import { updateJournal, type JournalFields, type ReviewFields } from './journal';
import type { JournalDB } from './schema';
import { getAllSettings } from './settings';

export interface ManualTradeInput {
  account: string;
  /** Contract, e.g. "MNQZ6", or just the product ("MNQ"). */
  symbol: string;
  direction: Direction;
  qty: number;
  /** Wall-clock time in the display timezone, "YYYY-MM-DDTHH:mm" or with ":ss". */
  entryLocal: string;
  entryPrice: number;
  exitLocal: string;
  exitPrice: number;
  /** Total commission for the round trip in dollars; null = use the default fee setting. */
  commission: number | null;
}

/** The optional journal fields that can be filled in while logging a trade. */
export type ManualReview = ReviewFields & { reviewed: boolean };

export const EMPTY_REVIEW: ManualReview = {
  playbookId: null,
  gradeId: null,
  checklist: [],
  stopPrice: null,
  maePoints: null,
  mfePoints: null,
  tagIds: [],
  levelNameIds: [],
  notes: '',
  reviewed: false,
};

/** Fills logged by hand all belong to this batch id (they come from no import). */
export const MANUAL_BATCH_ID = 'manual';

/** "2026-12-08T09:44" → "2026-12-08T09:44:00"; null if it isn't a date and time. */
function withSeconds(local: string): string | null {
  const m = local.trim().match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2})?$/);
  return m ? `${m[1]}T${m[2]}${m[3] ?? ':00'}` : null;
}

/** Check the input and turn it into fills. Throws an Error with a readable message. */
export function manualFills(input: ManualTradeInput, timeZone: string, knownRoots: Set<string>): Fill[] {
  if (!input.account.trim()) throw new Error('Enter the account.');
  const symbol = input.symbol.trim().toUpperCase();
  if (!symbol) throw new Error('Enter the contract, e.g. MNQZ6.');
  const root = symbolToRoot(symbol);
  if (!knownRoots.has(root)) throw new Error(`Unknown product "${root}". Add it in Settings → Contracts first (its point value is needed for P&L).`);
  if (!Number.isInteger(input.qty) || input.qty <= 0) throw new Error('Contracts must be a whole number above 0.');
  if (!(input.entryPrice > 0)) throw new Error('Enter the entry price.');

  const entryLocal = withSeconds(input.entryLocal);
  if (!entryLocal) throw new Error('Enter the entry date and time.');
  const entryTime = zonedToUtc(entryLocal, timeZone);

  const exitLocal = withSeconds(input.exitLocal);
  if (!exitLocal) throw new Error('Enter the exit date and time.');
  if (!(input.exitPrice > 0)) throw new Error('Enter the exit price.');
  const exitTime = zonedToUtc(exitLocal, timeZone);
  if (exitTime <= entryTime) throw new Error('The exit must be after the entry.');
  if (input.commission !== null && !(input.commission >= 0)) throw new Error('Commission can’t be negative.');

  const id = `manual-${randomId()}`;
  // The commission is for the round trip: half on each side.
  const perFill = input.commission === null ? null : Math.round((input.commission / 2) * 1e6) / 1e6;
  const now = nowIso();
  const fill = (part: 'entry' | 'exit', side: 'buy' | 'sell', price: number, time: string): Fill => {
    const externalId = `${id}:${part}`;
    return {
      ...newBase(fillIdFor('manual', externalId), now),
      source: 'manual',
      externalId,
      orderId: externalId,
      account: input.account.trim(),
      symbol,
      root,
      side,
      qty: input.qty,
      price,
      time,
      commission: perFill,
      importBatchId: MANUAL_BATCH_ID,
    };
  };
  const long = input.direction === 'long';
  return [fill('entry', long ? 'buy' : 'sell', input.entryPrice, entryTime), fill('exit', long ? 'sell' : 'buy', input.exitPrice, exitTime)];
}

/** Check the review fields. Throws an Error with a readable message. */
function checkReview(r: ManualReview): void {
  if (r.stopPrice !== null && !(r.stopPrice > 0)) throw new Error('The stop must be a price above 0.');
  for (const [name, v] of [['MAE', r.maePoints], ['MFE', r.mfePoints]] as const) {
    if (v !== null && !(v >= 0)) throw new Error(`${name} must be zero or more points.`);
  }
}

const hasReview = (r: ManualReview) =>
  r.playbookId !== null ||
  r.gradeId !== null ||
  r.checklist.length > 0 ||
  r.stopPrice !== null ||
  r.maePoints !== null ||
  r.mfePoints !== null ||
  r.tagIds.length > 0 ||
  r.levelNameIds.length > 0 ||
  r.notes.trim() !== '' ||
  r.reviewed;

/**
 * Save a hand-logged trade, and its journal entry if any review field is set, and return the
 * trade id. Refuses a trade that overlaps another trade on the same account and contract,
 * since the fills would merge into one position.
 */
export async function logManualTrade(db: JournalDB, input: ManualTradeInput, review: ManualReview = EMPTY_REVIEW): Promise<string> {
  const settings = await getAllSettings(db);
  const roots = new Set((await db.contractSpecs.toArray()).filter((s) => !s.deleted).map((s) => s.root));
  const fills = manualFills(input, settings.displayTimeZone, roots);
  checkReview(review);
  const [entry, exit] = fills;
  const from = entry.time;
  const to = exit.time;

  return db.transaction('rw', [db.fills, db.trades, db.tradeJournals, db.contractSpecs, db.settings, db.playbooks], async () => {
    const sameContract = (await db.trades.toArray()).filter((t) => !t.deleted && t.account === entry.account && t.symbol === entry.symbol);
    // An open trade (no exit yet) runs to the end of time.
    const clash = sameContract.find((t) => t.entryTime <= to && (t.exitTime ?? '9999') >= from);
    if (clash) {
      throw new Error(
        `This overlaps a ${clash.direction} ${clash.symbol} trade${clash.account ? ` on ${clash.account}` : ''} from ${clash.tradingDate}: two trades on one contract and account can't be open at the same time.`,
      );
    }
    await db.fills.bulkAdd(fills);
    await regroupAllTrades(db);
    const trade = (await db.trades.toArray()).find((t) => !t.deleted && t.allocations.some((a) => a.fillId === entry.id));
    if (!trade) throw new Error('The trade could not be built from these fills.');
    if (hasReview(review)) await updateJournal(db, trade.id, await journalFor(db, review));
    return trade.id;
  });
}

/**
 * The journal fields for a review. Like ticking on the trade's page, ticked items or Reviewed
 * save the playbook's checklist as the trade's snapshot (see domain/process.ts).
 */
async function journalFor(db: JournalDB, r: ManualReview): Promise<Partial<JournalFields>> {
  const playbook = r.playbookId ? await db.playbooks.get(r.playbookId) : undefined;
  const checklist: ChecklistItem[] = playbook ? r.checklist.map(({ id, label }) => ({ id, label })) : [];
  const snapshot = playbook && (checklist.length > 0 || r.reviewed) ? playbook.checklist.map(({ id, label }) => ({ id, label })) : null;
  const typedExcursion = r.maePoints !== null || r.mfePoints !== null;
  return {
    playbookId: playbook ? playbook.id : null,
    gradeId: r.gradeId,
    checklist,
    checklistSnapshot: snapshot,
    stopPrice: r.stopPrice,
    maePoints: r.maePoints,
    mfePoints: r.mfePoints,
    excursionSource: typedExcursion ? 'manual' : null,
    tagIds: r.tagIds,
    levelNameIds: [...new Set(r.levelNameIds)],
    notes: r.notes,
    reviewedAt: r.reviewed ? nowIso() : null,
  };
}
