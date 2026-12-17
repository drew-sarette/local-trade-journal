/**
 * Numbers for the dashboard: P&L for today / this week / this month, a summary per
 * account, and what still needs reviewing. Pure. Amounts are in the chosen unit.
 * Weeks start on Sunday (like the month calendar), so a Sunday-evening session counts
 * in the week that follows it.
 */
import type { DaySummary } from './days';
import { isReviewed } from './filters';
import { pnlIn, type TradeRow, type Unit } from './tradeRows';

const round2 = (x: number) => Math.round(x * 100) / 100;

/** The Sunday on or before `date` (YYYY-MM-DD). */
export function weekStart(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  day.setUTCDate(d - day.getUTCDay());
  return day.toISOString().slice(0, 10);
}

export const monthStart = (date: string) => `${date.slice(0, 7)}-01`;

/** The first date of the last `n` calendar days ending on `date` (so n = 1 gives `date`). */
export function lastDaysStart(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - (n - 1))).toISOString().slice(0, 10);
}

export interface PeriodTotal {
  net: number;
  /** Closed trades. */
  trades: number;
  wins: number;
}

/** Closed trades with a trading date from `from` (inclusive) on. */
export function periodTotal(rows: TradeRow[], unit: Unit, from: string): PeriodTotal {
  let net = 0;
  let trades = 0;
  let wins = 0;
  for (const row of rows) {
    const pnl = pnlIn(row, unit);
    if (pnl === null || row.trade.tradingDate < from) continue;
    net += pnl;
    trades++;
    if (pnl > 0) wins++;
  }
  return { net: round2(net), trades, wins };
}

export interface AccountSummary {
  account: string; // "" = trades imported without an account
  today: PeriodTotal;
  week: PeriodTotal;
  month: PeriodTotal;
  all: PeriodTotal;
  openTrades: number;
  lastTradeDate: string | null;
}

/** One summary per account, the most recently traded first. */
export function accountSummaries(rows: TradeRow[], unit: Unit, today: string): AccountSummary[] {
  const byAccount = new Map<string, TradeRow[]>();
  for (const row of rows) byAccount.set(row.trade.account, [...(byAccount.get(row.trade.account) ?? []), row]);
  return [...byAccount.entries()]
    .map(([account, list]) => ({
      account,
      today: periodTotal(list, unit, today),
      week: periodTotal(list, unit, weekStart(today)),
      month: periodTotal(list, unit, monthStart(today)),
      all: periodTotal(list, unit, ''),
      openTrades: list.filter((r) => r.trade.status === 'open').length,
      lastTradeDate: list.reduce<string | null>((max, r) => (max === null || r.trade.tradingDate > max ? r.trade.tradingDate : max), null),
    }))
    .sort((a, b) => (b.lastTradeDate ?? '').localeCompare(a.lastTradeDate ?? '') || a.account.localeCompare(b.account));
}

/** Trades whose "Reviewed" box isn't ticked, newest first. */
export const unreviewedTrades = (rows: TradeRow[]) =>
  rows.filter((r) => !isReviewed(r)).sort((a, b) => b.trade.entryTime.localeCompare(a.trade.entryTime));

/** Days with trades whose "Reviewed" box isn't ticked (input and output newest first). */
export const unreviewedDays = (days: DaySummary[], reviewed: Set<string>) => days.filter((d) => d.trades > 0 && !reviewed.has(d.date));

/** One day in the review list: the day itself and/or some of its trades still need a review. */
export interface ReviewItem {
  date: string;
  /** The day's own "Reviewed" box isn't ticked. */
  dayUnreviewed: boolean;
  /** Its trades that aren't reviewed, in the order they happened. */
  trades: TradeRow[];
}

/**
 * What still needs reviewing, grouped by trading day, newest day first: you review a day
 * and its trades together. Only days with trades are listed.
 */
export function reviewQueue(rows: TradeRow[], reviewedDays: Set<string>): ReviewItem[] {
  const byDate = new Map<string, ReviewItem>();
  for (const row of rows) {
    const date = row.trade.tradingDate;
    let item = byDate.get(date);
    if (!item) {
      item = { date, dayUnreviewed: !reviewedDays.has(date), trades: [] };
      byDate.set(date, item);
    }
    if (!isReviewed(row)) item.trades.push(row);
  }
  return [...byDate.values()]
    .filter((i) => i.dayUnreviewed || i.trades.length > 0)
    .map((i) => ({ ...i, trades: i.trades.sort((a, b) => a.trade.entryTime.localeCompare(b.trade.entryTime)) }))
    .sort((a, b) => b.date.localeCompare(a.date));
}
