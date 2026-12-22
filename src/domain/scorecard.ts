/**
 * The trader scorecard: everything measured in R (multiples of the initial risk). Pure.
 *
 * Only closed trades with a stop price count, because R needs the risk. A trade's risk in
 * points per contract is |avg entry − stop|; R = net P&L ÷ (risk × point value × contracts),
 * as in tradeRows.ts. MAE and MFE are points per contract too, so MAE in R = MAE ÷ risk.
 *
 * - Net expectancy: average R per trade (after fees).
 * - Break-even win rate: the win rate at which your payoff (average win R ÷ |average loss R|)
 *   breaks even, 1 ÷ (1 + payoff); compared with the actual win rate.
 * - Winners: how far they ran in your favor (MFE in R) next to the R you kept, and how far
 *   they went against you first (MAE in R). Only winners with an MFE / MAE count.
 * - Losers: how far they went in your favor before turning (MFE in R).
 * - After a streak: expectancy of the trade that follows 1 or 2 wins (or losses) in a row.
 *   The previous trades are all closed trades in the set, by entry time and across days, with
 *   or without a stop. "After 2 wins" means the last two were wins (longer streaks included).
 *   A breakeven trade is neither, so it ends a streak.
 */
import type { TradeRow } from './tradeRows';

export interface Avg {
  value: number | null;
  /** Trades it was measured from. */
  count: number;
}

export type StreakId = 'all' | 'win1' | 'win2' | 'loss1' | 'loss2';
export const STREAK_IDS: StreakId[] = ['all', 'win1', 'win2', 'loss1', 'loss2'];

export interface StreakRow {
  id: StreakId;
  trades: number;
  winRate: number | null;
  expectancyR: number | null;
}

export interface Scorecard {
  closedTrades: number;
  /** Closed trades with a stop, which are the ones measured. */
  trades: number;
  wins: number;
  losses: number;
  expectancyR: number | null;
  winRate: number | null;
  avgWinR: number | null;
  avgLossR: number | null;
  /** Average win R ÷ |average loss R|; Infinity with wins and no losses. */
  payoff: number | null;
  breakevenWinRate: number | null;
  winnersMfeR: Avg;
  /** Realized R of the same winners as winnersMfeR, so the two compare. */
  winnersRealizedR: Avg;
  /** Realized ÷ MFE of those winners: the share of the move you kept. */
  capture: number | null;
  winnersMaeR: Avg;
  losersMfeR: Avg;
  afterStreak: StreakRow[];
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const avg = (xs: number[]): Avg => ({ value: xs.length ? r2(xs.reduce((a, b) => a + b, 0) / xs.length) : null, count: xs.length });

/** Initial risk in points per contract, or null without a usable stop. */
export function riskPoints(row: TradeRow): number | null {
  const stop = row.journal?.stopPrice ?? null;
  if (stop === null) return null;
  const risk = Math.abs(row.trade.avgEntry - stop);
  return risk > 0 ? risk : null;
}

/** MAE or MFE of a trade in R, or null without a stop or without that excursion. */
export function excursionR(row: TradeRow, which: 'mae' | 'mfe'): number | null {
  const risk = riskPoints(row);
  const points = which === 'mae' ? row.maePoints : row.mfePoints;
  return risk === null || points === null ? null : points / risk;
}

const outcome = (row: TradeRow) => {
  const p = row.trade.pnlNet ?? 0;
  return p > 0 ? 'win' : p < 0 ? 'loss' : 'even';
};

export function buildScorecard(rows: TradeRow[]): Scorecard {
  const closed = rows.filter((r) => r.trade.status === 'closed' && r.trade.pnlNet !== null);
  const measured = closed.filter((r) => r.r !== null);
  const rs = measured.map((r) => r.r!);
  const winsR = rs.filter((r) => r > 0);
  const lossesR = rs.filter((r) => r < 0);

  const avgWinR = avg(winsR).value;
  const avgLossR = avg(lossesR).value;
  const payoff = avgWinR === null ? null : avgLossR === null ? Infinity : avgWinR / -avgLossR;
  const breakevenWinRate = payoff === null ? null : payoff === Infinity ? 0 : 1 / (1 + payoff);

  // Winners that have an MFE: their MFE next to the R they kept.
  const winners = measured.filter((r) => r.r! > 0);
  const losers = measured.filter((r) => r.r! < 0);
  const withMfe = winners.filter((r) => r.mfePoints !== null);
  const winnersMfeR = avg(withMfe.map((r) => excursionR(r, 'mfe')!));
  const winnersRealizedR = avg(withMfe.map((r) => r.r!));
  const capture = winnersMfeR.value && winnersRealizedR.value !== null ? winnersRealizedR.value / winnersMfeR.value : null;

  return {
    closedTrades: closed.length,
    trades: measured.length,
    wins: winsR.length,
    losses: lossesR.length,
    expectancyR: avg(rs).value,
    winRate: rs.length ? winsR.length / rs.length : null,
    avgWinR,
    avgLossR,
    payoff: payoff === null || payoff === Infinity ? payoff : r2(payoff),
    breakevenWinRate,
    winnersMfeR,
    winnersRealizedR,
    capture,
    winnersMaeR: avg(winners.filter((r) => r.maePoints !== null).map((r) => excursionR(r, 'mae')!)),
    losersMfeR: avg(losers.filter((r) => r.mfePoints !== null).map((r) => excursionR(r, 'mfe')!)),
    afterStreak: afterStreak(closed),
  };
}

/** Expectancy in R of the next trade after 1 or 2 wins or losses in a row. */
export function afterStreak(closed: TradeRow[]): StreakRow[] {
  const ordered = [...closed].sort(
    (a, b) => a.trade.entryTime.localeCompare(b.trade.entryTime) || (a.trade.exitTime ?? '').localeCompare(b.trade.exitTime ?? ''),
  );
  const buckets: Record<StreakId, number[]> = { all: [], win1: [], win2: [], loss1: [], loss2: [] };
  ordered.forEach((row, i) => {
    if (row.r === null) return;
    buckets.all.push(row.r);
    const prev1 = i >= 1 ? outcome(ordered[i - 1]) : null;
    const prev2 = i >= 2 ? outcome(ordered[i - 2]) : null;
    if (prev1 === 'win') {
      buckets.win1.push(row.r);
      if (prev2 === 'win') buckets.win2.push(row.r);
    } else if (prev1 === 'loss') {
      buckets.loss1.push(row.r);
      if (prev2 === 'loss') buckets.loss2.push(row.r);
    }
  });
  return STREAK_IDS.map((id) => {
    const xs = buckets[id];
    return { id, trades: xs.length, winRate: xs.length ? xs.filter((x) => x > 0).length / xs.length : null, expectancyR: avg(xs).value };
  });
}
