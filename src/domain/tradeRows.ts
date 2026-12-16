/**
 * A TradeRow joins a trade with its journal entry and adds derived values (R, MAE/MFE in
 * dollars). Lists, filters and stats all work on TradeRows. Pure functions, no database.
 */
import type { DayLevel, Trade, TradeJournal } from './types';

export interface TradeRow {
  trade: Trade;
  journal: TradeJournal | null;
  pointValue: number;
  setupId: string | null;
  gradeId: string | null;
  tagIds: string[];
  /** Level *names* (e.g. "PDH") the trade was taken at, via the day's levels. */
  levelNameIds: string[];
  /** Net P&L in R (multiples of initial risk), if a stop price is set. */
  r: number | null;
  maeDollars: number | null;
  mfeDollars: number | null;
}

export function buildTradeRows(
  trades: Trade[],
  journals: TradeJournal[],
  pointValues: Map<string, number>,
  dayLevels: DayLevel[],
): TradeRow[] {
  const journalById = new Map(journals.filter((j) => !j.deleted).map((j) => [j.id, j]));
  const levelNameByLevelId = new Map(dayLevels.filter((l) => !l.deleted).map((l) => [l.id, l.levelNameId]));

  return trades
    .filter((t) => !t.deleted)
    .map((trade) => {
      const journal = journalById.get(trade.id) ?? null;
      const pointValue = pointValues.get(trade.root) ?? 1;
      const levelNameIds = (journal?.levelIds ?? [])
        .map((id) => levelNameByLevelId.get(id))
        .filter((id): id is string => id !== undefined);
      return {
        trade,
        journal,
        pointValue,
        setupId: journal?.setupId ?? null,
        gradeId: journal?.gradeId ?? null,
        tagIds: journal?.tagIds ?? [],
        levelNameIds: [...new Set(levelNameIds)],
        r: rMultiple(trade, journal?.stopPrice ?? null, pointValue),
        maeDollars: excursionDollars(journal?.maePoints ?? null, trade, pointValue),
        mfeDollars: excursionDollars(journal?.mfePoints ?? null, trade, pointValue),
      };
    });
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
