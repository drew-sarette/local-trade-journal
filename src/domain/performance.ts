/**
 * Performance over time: equity curve, drawdown/run-up, streaks, risk ratios, P&L by
 * hour and by calendar month. Pure. Amounts are in the chosen unit (see stats.ts).
 *
 * Definitions:
 * - Equity curve: cumulative P&L of closed trades in the order they were closed,
 *   starting from 0 before the first trade.
 * - Max drawdown: the largest drop of the equity curve from a high to a later low.
 * - Max run-up: the largest rise of the equity curve from a low to a later high.
 * - Streaks: consecutive winning (or losing) trades in the order they were closed.
 *   A breakeven trade ends both kinds of streak.
 * - Daily P&L: per trading day (the trade's entry date, like the Days page), only days
 *   with closed trades. Days without trades are not counted as 0.
 * - Sharpe  = mean daily P&L ÷ standard deviation of daily P&L × √252.
 * - Sortino = mean daily P&L ÷ downside deviation × √252, where the downside deviation
 *   is √(mean of min(daily P&L, 0)²) over all days.
 * - Calmar  = annualized P&L (mean daily P&L × 252) ÷ max drawdown.
 *   The app doesn't know your account size, so these use P&L amounts instead of
 *   percentage returns, with a risk-free rate of 0. The ratios are unitless and compare
 *   fairly between periods; they are not comparable with a fund's published Sharpe.
 */
import { formatInZone } from './time';
import { pnlIn, type TradeRow, type Unit } from './tradeRows';

export const TRADING_DAYS_PER_YEAR = 252;

const round2 = (x: number) => Math.round(x * 100) / 100;

export interface EquityPoint {
  row: TradeRow;
  /** P&L of this trade. */
  pnl: number;
  /** Cumulative P&L after this trade. */
  equity: number;
}

/** Closed trades in the order they were closed, with the running total. */
export function equityCurve(rows: TradeRow[], unit: Unit): EquityPoint[] {
  const closed = rows
    .map((row) => ({ row, pnl: pnlIn(row, unit) }))
    .filter((x): x is { row: TradeRow; pnl: number } => x.pnl !== null)
    .sort((a, b) => (a.row.trade.exitTime ?? '').localeCompare(b.row.trade.exitTime ?? '') || a.row.trade.entryTime.localeCompare(b.row.trade.entryTime));
  let equity = 0;
  return closed.map(({ row, pnl }) => {
    equity += pnl;
    return { row, pnl, equity: round2(equity) };
  });
}

/**
 * A move of the equity curve between two points. Indexes are positions in the curve,
 * with -1 meaning "the start" (equity 0, before the first trade).
 */
export interface Excursion {
  amount: number; // >= 0
  fromIndex: number;
  toIndex: number;
}

const equityAt = (curve: EquityPoint[], i: number) => (i < 0 ? 0 : curve[i].equity);

/** Largest high-to-later-low drop. null when the curve is empty. */
export function maxDrawdown(curve: EquityPoint[]): Excursion | null {
  if (!curve.length) return null;
  let peak = -1;
  let best: Excursion = { amount: 0, fromIndex: -1, toIndex: -1 };
  for (let i = 0; i < curve.length; i++) {
    if (curve[i].equity > equityAt(curve, peak)) peak = i;
    const drop = equityAt(curve, peak) - curve[i].equity;
    if (drop > best.amount) best = { amount: round2(drop), fromIndex: peak, toIndex: i };
  }
  return best;
}

/** Largest low-to-later-high rise. null when the curve is empty. */
export function maxRunup(curve: EquityPoint[]): Excursion | null {
  if (!curve.length) return null;
  let low = -1;
  let best: Excursion = { amount: 0, fromIndex: -1, toIndex: -1 };
  for (let i = 0; i < curve.length; i++) {
    if (curve[i].equity < equityAt(curve, low)) low = i;
    const rise = curve[i].equity - equityAt(curve, low);
    if (rise > best.amount) best = { amount: round2(rise), fromIndex: low, toIndex: i };
  }
  return best;
}

export interface Streaks {
  longestWin: number;
  longestLoss: number;
  /** The streak at the end: positive = wins in a row, negative = losses in a row, 0 = last trade was breakeven. */
  current: number;
}

export function streaks(curve: EquityPoint[]): Streaks {
  let longestWin = 0;
  let longestLoss = 0;
  let current = 0;
  for (const { pnl } of curve) {
    if (pnl > 0) current = current > 0 ? current + 1 : 1;
    else if (pnl < 0) current = current < 0 ? current - 1 : -1;
    else current = 0;
    longestWin = Math.max(longestWin, current);
    longestLoss = Math.max(longestLoss, -current);
  }
  return { longestWin, longestLoss, current };
}

/** Net P&L per trading day (days with closed trades only), oldest first. */
export function dailyPnl(rows: TradeRow[], unit: Unit): { date: string; pnl: number }[] {
  const byDate = new Map<string, number>();
  for (const row of rows) {
    const pnl = pnlIn(row, unit);
    if (pnl !== null) byDate.set(row.trade.tradingDate, (byDate.get(row.trade.tradingDate) ?? 0) + pnl);
  }
  return [...byDate.entries()].map(([date, pnl]) => ({ date, pnl: round2(pnl) })).sort((a, b) => a.date.localeCompare(b.date));
}

export interface RiskRatios {
  days: number;
  sharpe: number | null;
  sortino: number | null;
  calmar: number | null;
}

/** Sharpe, Sortino and Calmar from daily P&L (see the definitions at the top). null = not enough data. */
export function riskRatios(daily: number[], drawdown: number | null): RiskRatios {
  const n = daily.length;
  const ratio = (x: number) => Math.round(x * 100) / 100;
  if (n < 2) return { days: n, sharpe: null, sortino: null, calmar: null };
  const mean = daily.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(daily.reduce((a, x) => a + (x - mean) ** 2, 0) / (n - 1)); // sample standard deviation
  const downside = Math.sqrt(daily.reduce((a, x) => a + Math.min(x, 0) ** 2, 0) / n);
  const annual = Math.sqrt(TRADING_DAYS_PER_YEAR);
  return {
    days: n,
    sharpe: sd > 0 ? ratio((mean / sd) * annual) : null,
    sortino: downside > 0 ? ratio((mean / downside) * annual) : null,
    calmar: drawdown ? ratio((mean * TRADING_DAYS_PER_YEAR) / drawdown) : null,
  };
}

/** The hour (0–23) a trade was entered, in the display timezone. */
export const entryHour = (row: TradeRow, timeZone: string) => Number(formatInZone(row.trade.entryTime, timeZone, 'H'));

// ---------- month calendar ----------

export interface CalendarDay {
  date: string; // "YYYY-MM-DD"
  inMonth: boolean;
}

/** Weeks (Sunday first) covering `month` ("YYYY-MM"), padded with days of the neighbouring months. */
export function monthWeeks(month: string): CalendarDay[][] {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const start = new Date(first);
  start.setUTCDate(1 - first.getUTCDay()); // back to Sunday
  const weeks: CalendarDay[][] = [];
  const d = new Date(start);
  do {
    const week: CalendarDay[] = [];
    for (let i = 0; i < 7; i++) {
      week.push({ date: d.toISOString().slice(0, 10), inMonth: d.getUTCMonth() === m - 1 });
      d.setUTCDate(d.getUTCDate() + 1);
    }
    weeks.push(week);
  } while (d.getUTCMonth() === m - 1);
  return weeks;
}

/** "YYYY-MM" plus `delta` months. */
export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}
