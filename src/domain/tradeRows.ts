/**
 * A TradeRow joins a trade with its journal entry and adds derived values (R, MAE/MFE in
 * dollars). Lists, filters and stats all work on TradeRows. Pure functions, no database.
 */
import { judgeProcess, type Process } from './process';
import type { ChecklistItem, DayLevel, Setup, Trade, TradeJournal } from './types';

/**
 * How P&L and excursions are shown and counted.
 * - points: per contract, before fees (avg exit − avg entry; MAE/MFE points). Comparable across NQ/MNQ/NNQ.
 * - dollars: net of fees for P&L; MAE/MFE × point value × contracts.
 */
export type Unit = 'points' | 'dollars';

/** A trade's P&L in the chosen unit (null while open). */
export function pnlIn(row: TradeRow, unit: Unit): number | null {
  return unit === 'points' ? row.trade.pnlPoints : row.trade.pnlNet;
}

/** MAE or MFE in the chosen unit (null if not set). */
export function excursionIn(row: TradeRow, which: 'mae' | 'mfe', unit: Unit): number | null {
  if (which === 'mae') return unit === 'points' ? row.maePoints : row.maeDollars;
  return unit === 'points' ? row.mfePoints : row.mfeDollars;
}

export interface TradeRow {
  trade: Trade;
  journal: TradeJournal | null;
  pointValue: number;
  setupId: string | null;
  gradeId: string | null;
  tagIds: string[];
  /** Level *names* (e.g. "PDH") the trade was taken at. */
  levelNameIds: string[];
  maePoints: number | null;
  mfePoints: number | null;
  /** Net P&L in R (multiples of initial risk), if a stop price is set. */
  r: number | null;
  maeDollars: number | null;
  mfeDollars: number | null;
  /** Whether the trade followed its playbook; null = not rated (see domain/process.ts). */
  process: Process | null;
  /** The playbook checklist items not ticked on a rated trade. */
  skippedItems: ChecklistItem[];
}

export function buildTradeRows(
  trades: Trade[],
  journals: TradeJournal[],
  pointValues: Map<string, number>,
  dayLevels: DayLevel[],
  playbookById: Map<string, Setup> = new Map(),
): TradeRow[] {
  const journalById = new Map(journals.filter((j) => !j.deleted).map((j) => [j.id, j]));
  const levelNameByLevelId = levelNameIndex(dayLevels);

  return trades
    .filter((t) => !t.deleted)
    .map((trade) => {
      const journal = journalById.get(trade.id) ?? null;
      const pointValue = pointValues.get(trade.root) ?? 1;
      const levelNameIds = tradeLevelNameIds(journal, levelNameByLevelId);
      const judged = judgeProcess(journal, journal?.setupId ? playbookById.get(journal.setupId) : undefined);
      return {
        trade,
        journal,
        pointValue,
        setupId: journal?.setupId ?? null,
        gradeId: journal?.gradeId ?? null,
        tagIds: journal?.tagIds ?? [],
        levelNameIds: [...new Set(levelNameIds)],
        maePoints: journal?.maePoints ?? null,
        mfePoints: journal?.mfePoints ?? null,
        r: rMultiple(trade, journal?.stopPrice ?? null, pointValue),
        maeDollars: excursionDollars(journal?.maePoints ?? null, trade, pointValue),
        mfeDollars: excursionDollars(journal?.mfePoints ?? null, trade, pointValue),
        process: judged.process,
        skippedItems: judged.skipped,
      };
    });
}

/**
 * The level names a trade was taken at: its own list, or for older entries (and old
 * backups) the names of the day levels it was linked to.
 */
export function tradeLevelNameIds(journal: TradeJournal | null | undefined, levelNameByLevelId: Map<string, string>): string[] {
  if (!journal) return [];
  if (journal.levelNameIds) return journal.levelNameIds;
  return [...new Set(journal.levelIds.map((id) => levelNameByLevelId.get(id)).filter((id): id is string => id !== undefined))];
}

/** Level id → level name id, for tradeLevelNameIds. */
export function levelNameIndex(dayLevels: DayLevel[]): Map<string, string> {
  return new Map(dayLevels.filter((l) => !l.deleted).map((l) => [l.id, l.levelNameId]));
}

/**
 * R = net P&L ÷ initial risk, where initial risk = |avg entry − stop| × point value × contracts.
 * Null if there is no stop, the trade is open, or the stop equals the entry.
 */
export function rMultiple(trade: Trade, stopPrice: number | null, pointValue: number): number | null {
  if (stopPrice === null || trade.pnlNet === null) return null;
  const risk = Math.abs(trade.avgEntry - stopPrice) * pointValue * trade.totalQty;
  return risk > 0 ? Math.round((trade.pnlNet / risk) * 100) / 100 : null;
}

/** MAE/MFE points (per contract) → dollars for the whole trade (× point value × contracts). */
export function excursionDollars(points: number | null, trade: Trade, pointValue: number): number | null {
  return points === null ? null : Math.round(points * pointValue * trade.totalQty * 100) / 100;
}
