/**
 * A TradeRow joins a trade with its journal entry and adds derived values (R, MAE/MFE in
 * dollars). Lists, filters and stats all work on TradeRows. Pure functions, no database.
 */
import { judgeProcess, type Process } from './process';
import type { ChecklistItem, Playbook, Trade, TradeJournal } from './types';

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
  playbookId: string | null;
  gradeId: string | null;
  /** The trade's own tags and its day's tags, each once: what filters and breakdowns use. */
  tagIds: string[];
  /** Tags set on the trade itself. */
  ownTagIds: string[];
  /** Tags of the trade's day in the day journal (see withDayTags). */
  dayTagIds: string[];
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
  playbookById: Map<string, Playbook> = new Map(),
): TradeRow[] {
  const journalById = new Map(journals.filter((j) => !j.deleted).map((j) => [j.id, j]));

  return trades
    .filter((t) => !t.deleted)
    .map((trade) => {
      const journal = journalById.get(trade.id) ?? null;
      const pointValue = pointValues.get(trade.root) ?? 1;
      const judged = judgeProcess(journal, journal?.playbookId ? playbookById.get(journal.playbookId) : undefined);
      return {
        trade,
        journal,
        pointValue,
        playbookId: journal?.playbookId ?? null,
        gradeId: journal?.gradeId ?? null,
        tagIds: journal?.tagIds ?? [],
        ownTagIds: journal?.tagIds ?? [],
        dayTagIds: [],
        levelNameIds: journal?.levelNameIds ?? [],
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
 * The rows with the day tags of their trading day added: trades inherit their day's tags.
 * Kept out of buildTradeRows so a day edit doesn't rebuild every row from the tables.
 */
export function withDayTags(rows: TradeRow[], tagsByDate: Map<string, string[]>): TradeRow[] {
  return rows.map((row) => {
    const dayTagIds = tagsByDate.get(row.trade.tradingDate) ?? [];
    if (dayTagIds.length === 0 && row.dayTagIds.length === 0) return row;
    return { ...row, dayTagIds, tagIds: [...new Set([...row.ownTagIds, ...dayTagIds])] };
  });
}

/**
 * R = net P&L ÷ initial risk, where initial risk = |avg entry − stop| × point value × contracts.
 * Null if there is no stop, the trade is open, or the stop equals the entry.
 */
export function rMultiple(trade: Pick<Trade, 'avgEntry' | 'totalQty' | 'pnlNet'>, stopPrice: number | null, pointValue: number): number | null {
  if (stopPrice === null || trade.pnlNet === null) return null;
  const risk = Math.abs(trade.avgEntry - stopPrice) * pointValue * trade.totalQty;
  return risk > 0 ? Math.round((trade.pnlNet / risk) * 100) / 100 : null;
}

/** MAE/MFE points (per contract) → dollars for the whole trade (× point value × contracts). */
export function excursionDollars(points: number | null, trade: Pick<Trade, 'totalQty'>, pointValue: number): number | null {
  return points === null ? null : Math.round(points * pointValue * trade.totalQty * 100) / 100;
}
