/**
 * Statistics per trading DAY (not per trade): green and red days, streaks of them, totals
 * per week / month / year, and which tags show up on green and on red days. Pure.
 *
 * A trading day is a date with at least one closed trade. Its result is the sum of its
 * closed trades' P&L in the chosen unit: green above 0, red below 0, flat at exactly 0.
 * A day's tags are its day-journal tags together with the tags of its trades.
 */
import { weekStart } from './dashboard';
import { pnlIn, type TradeRow, type Unit } from './tradeRows';

const cents = (x: number) => Math.round(x * 100) / 100;

export interface DayResult {
  date: string;
  net: number;
  /** Closed trades. */
  trades: number;
  /** Day tags and trade tags of the day, each once. */
  tagIds: Set<string>;
}

export const isGreen = (d: DayResult) => d.net > 0;
export const isRed = (d: DayResult) => d.net < 0;

/** One result per trading day, oldest first. `dayTags`: the day-journal tags per date. */
export function dailyResults(rows: TradeRow[], unit: Unit, dayTags: Map<string, string[]> = new Map()): DayResult[] {
  const byDate = new Map<string, DayResult>();
  for (const row of rows) {
    const pnl = pnlIn(row, unit);
    if (pnl === null) continue;
    const date = row.trade.tradingDate;
    let d = byDate.get(date);
    if (!d) {
      d = { date, net: 0, trades: 0, tagIds: new Set(dayTags.get(date) ?? []) };
      byDate.set(date, d);
    }
    d.net += pnl;
    d.trades++;
    for (const id of row.tagIds) d.tagIds.add(id);
  }
  return [...byDate.values()].map((d) => ({ ...d, net: cents(d.net) })).sort((a, b) => a.date.localeCompare(b.date));
}

export interface DaySummaryStats {
  days: number;
  green: number;
  red: number;
  flat: number;
  /** Green days ÷ trading days. */
  greenRate: number | null;
  net: number;
  avgDay: number | null;
  avgGreen: number | null;
  avgRed: number | null;
  best: DayResult | null;
  worst: DayResult | null;
}

export function daySummary(days: DayResult[]): DaySummaryStats {
  const green = days.filter(isGreen);
  const red = days.filter(isRed);
  const sum = (list: DayResult[]) => list.reduce((a, d) => a + d.net, 0);
  const net = cents(sum(days));
  return {
    days: days.length,
    green: green.length,
    red: red.length,
    flat: days.length - green.length - red.length,
    greenRate: days.length ? green.length / days.length : null,
    net,
    avgDay: days.length ? cents(net / days.length) : null,
    avgGreen: green.length ? cents(sum(green) / green.length) : null,
    avgRed: red.length ? cents(sum(red) / red.length) : null,
    best: days.reduce<DayResult | null>((b, d) => (b === null || d.net > b.net ? d : b), null),
    worst: days.reduce<DayResult | null>((w, d) => (w === null || d.net < w.net ? d : w), null),
  };
}

export interface DayStreak {
  length: number;
  /** First and last date of the streak; null when there was none. */
  from: string | null;
  to: string | null;
}

export interface DayStreaks {
  longestGreen: DayStreak;
  longestRed: DayStreak;
  /** Days in a row up to the latest: positive = green, negative = red, 0 = last day flat. */
  current: number;
}

/**
 * Green and red days in a row, counting trading days only (a weekend or a day off does not
 * break a streak; a flat day does). `days` must be oldest first.
 */
export function dayStreaks(days: DayResult[]): DayStreaks {
  const none = (): DayStreak => ({ length: 0, from: null, to: null });
  const longest = { green: none(), red: none() };
  let run = 0; // signed, like `current`
  let runStart: string | null = null;
  for (const d of days) {
    const sign = isGreen(d) ? 1 : isRed(d) ? -1 : 0;
    if (sign === 0) {
      run = 0;
      continue;
    }
    if (Math.sign(run) === sign) run += sign;
    else {
      run = sign;
      runStart = d.date;
    }
    const best = sign > 0 ? longest.green : longest.red;
    if (Math.abs(run) > best.length) Object.assign(best, { length: Math.abs(run), from: runStart, to: d.date });
  }
  return { longestGreen: longest.green, longestRed: longest.red, current: run };
}

export type Period = 'week' | 'month' | 'year';

export interface PeriodTotals {
  /** First date of the period: the week's Sunday, "YYYY-MM-01", or "YYYY-01-01". */
  start: string;
  days: number;
  green: number;
  red: number;
  net: number;
  best: number;
  worst: number;
}

export function periodStart(date: string, period: Period): string {
  if (period === 'week') return weekStart(date);
  if (period === 'month') return `${date.slice(0, 7)}-01`;
  return `${date.slice(0, 4)}-01-01`;
}

/** Last date of the period that starts on `start`. */
export function periodEnd(start: string, period: Period): string {
  const [y, m, d] = start.split('-').map(Number);
  const end =
    period === 'week' ? new Date(Date.UTC(y, m - 1, d + 6)) : period === 'month' ? new Date(Date.UTC(y, m, 0)) : new Date(Date.UTC(y, 11, 31));
  return end.toISOString().slice(0, 10);
}

/** Totals per week, month or year, oldest first (only periods with trading days). */
export function periodTotals(days: DayResult[], period: Period): PeriodTotals[] {
  const byStart = new Map<string, PeriodTotals>();
  for (const d of days) {
    const start = periodStart(d.date, period);
    let p = byStart.get(start);
    if (!p) {
      p = { start, days: 0, green: 0, red: 0, net: 0, best: d.net, worst: d.net };
      byStart.set(start, p);
    }
    p.days++;
    if (isGreen(d)) p.green++;
    if (isRed(d)) p.red++;
    p.net += d.net;
    p.best = Math.max(p.best, d.net);
    p.worst = Math.min(p.worst, d.net);
  }
  return [...byStart.values()].map((p) => ({ ...p, net: cents(p.net) })).sort((a, b) => a.start.localeCompare(b.start));
}

export interface TagDayStats {
  tagId: string;
  days: number;
  green: number;
  red: number;
  net: number;
  /** Share of all green days / all red days that have the tag (0..1). */
  onGreen: number;
  onRed: number;
}

/**
 * Per tag: on how many green and red days it appears, and the total of those days.
 * Only tags passing `include` count. Sorted by number of days, most first.
 */
export function tagDayStats(days: DayResult[], include: (tagId: string) => boolean): TagDayStats[] {
  const totalGreen = days.filter(isGreen).length;
  const totalRed = days.filter(isRed).length;
  const byTag = new Map<string, TagDayStats>();
  for (const d of days) {
    for (const id of d.tagIds) {
      if (!include(id)) continue;
      let t = byTag.get(id);
      if (!t) {
        t = { tagId: id, days: 0, green: 0, red: 0, net: 0, onGreen: 0, onRed: 0 };
        byTag.set(id, t);
      }
      t.days++;
      if (isGreen(d)) t.green++;
      if (isRed(d)) t.red++;
      t.net += d.net;
    }
  }
  return [...byTag.values()]
    .map((t) => ({ ...t, net: cents(t.net), onGreen: totalGreen ? t.green / totalGreen : 0, onRed: totalRed ? t.red / totalRed : 0 }))
    .sort((a, b) => b.days - a.days || a.tagId.localeCompare(b.tagId));
}

/**
 * Days whose DAY JOURNAL has the tags (any or all of them); trade tags don't count here.
 * No tags: every day.
 */
export function filterByDayTags(days: DayResult[], dayTags: Map<string, string[]>, tagIds: string[], mode: 'any' | 'all'): DayResult[] {
  if (tagIds.length === 0) return days;
  return days.filter((d) => {
    const own = new Set(dayTags.get(d.date) ?? []);
    return mode === 'all' ? tagIds.every((id) => own.has(id)) : tagIds.some((id) => own.has(id));
  });
}
