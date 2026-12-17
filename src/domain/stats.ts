/**
 * Performance statistics for a set of trades. Pure.
 *
 * Every amount is in the chosen unit: dollars NET of fees, or points per contract BEFORE
 * fees (see Unit in tradeRows.ts). Wins and losses are judged in that unit too.
 *
 * Definitions:
 * - Only closed trades count; open trades are reported separately.
 * - Win = P&L > 0, loss = P&L < 0, breakeven = exactly 0.
 * - Win rate      = wins ÷ closed trades (breakevens count as "not a win").
 * - Average win   = total of winning trades ÷ number of wins.
 * - Average loss  = total of losing trades ÷ number of losses (a negative number).
 * - Profit factor = total won ÷ |total lost|. Infinity if there are wins but no losses.
 * - Expectancy    = net P&L ÷ closed trades (what an average trade made).
 * - Average R     = mean of R over trades that have a stop set.
 */
import { pnlIn, type TradeRow, type Unit } from './tradeRows';

export interface Stats {
  trades: number; // closed trades
  openTrades: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number | null; // 0..1
  net: number;
  grossWon: number;
  grossLost: number; // negative or 0
  fees: number;
  avgWin: number | null;
  avgLoss: number | null;
  profitFactor: number | null; // null when there is nothing to divide
  expectancy: number | null;
  largestWin: number | null;
  largestLoss: number | null;
  avgR: number | null;
  rCount: number; // trades with R
}

const cents = (x: number) => Math.round(x * 100) / 100;

export function computeStats(rows: TradeRow[], unit: Unit = 'dollars'): Stats {
  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let grossWon = 0;
  let grossLost = 0;
  let fees = 0;
  let largestWin: number | null = null;
  let largestLoss: number | null = null;
  let rSum = 0;
  let rCount = 0;
  let openTrades = 0;

  for (const row of rows) {
    const pnl = pnlIn(row, unit);
    if (pnl === null) {
      openTrades++;
      continue;
    }
    fees += row.trade.fees;
    if (pnl > 0) {
      wins++;
      grossWon += pnl;
      largestWin = Math.max(largestWin ?? pnl, pnl);
    } else if (pnl < 0) {
      losses++;
      grossLost += pnl;
      largestLoss = Math.min(largestLoss ?? pnl, pnl);
    } else {
      breakeven++;
    }
    if (row.r !== null) {
      rSum += row.r;
      rCount++;
    }
  }

  const trades = wins + losses + breakeven;
  const net = grossWon + grossLost;
  return {
    trades,
    openTrades,
    wins,
    losses,
    breakeven,
    winRate: trades ? wins / trades : null,
    net: cents(net),
    grossWon: cents(grossWon),
    grossLost: cents(grossLost),
    fees: cents(fees),
    avgWin: wins ? cents(grossWon / wins) : null,
    avgLoss: losses ? cents(grossLost / losses) : null,
    profitFactor: losses ? Math.round((grossWon / -grossLost) * 100) / 100 : wins ? Infinity : null,
    expectancy: trades ? cents(net / trades) : null,
    largestWin,
    largestLoss,
    avgR: rCount ? Math.round((rSum / rCount) * 100) / 100 : null,
    rCount,
  };
}

export interface Breakdown {
  key: string; // group id, or NONE_KEY
  stats: Stats;
}

export const NONE_KEY = '__none__';

/**
 * Group trades and compute stats per group. `keysOf` returns the group(s) a trade belongs
 * to: a trade with several tags counts once in EACH of its tags' groups. A trade with no
 * keys goes into the NONE_KEY group. Groups are sorted by net P&L, best first.
 */
export function breakdown(rows: TradeRow[], keysOf: (row: TradeRow) => string[], unit: Unit = 'dollars'): Breakdown[] {
  const groups = new Map<string, TradeRow[]>();
  for (const row of rows) {
    const keys = keysOf(row);
    for (const key of keys.length ? keys : [NONE_KEY]) {
      const list = groups.get(key) ?? [];
      list.push(row);
      groups.set(key, list);
    }
  }
  return [...groups.entries()]
    .map(([key, list]) => ({ key, stats: computeStats(list, unit) }))
    .sort((a, b) => b.stats.net - a.stats.net);
}

/**
 * Payoff: how big the average win is compared with the average loss (avg win ÷ |avg loss|).
 * Infinity with wins but no losses; null without wins.
 */
export function payoffRatio(s: Stats): number | null {
  if (s.avgWin === null) return null;
  if (s.avgLoss === null || s.avgLoss === 0) return Infinity;
  return s.avgWin / -s.avgLoss;
}

/**
 * The win rate at which a trader with this payoff breaks even: wins × avg win = losses ×
 * |avg loss| ⇔ win rate = 1 ÷ (1 + payoff). (Breakeven trades are ignored.)
 */
export function breakevenWinRate(payoff: number | null): number | null {
  if (payoff === null) return null;
  return payoff === Infinity ? 0 : 1 / (1 + payoff);
}
