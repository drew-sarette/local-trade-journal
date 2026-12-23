/**
 * Trade filters, sorting, and converting filters to/from the URL query string.
 * Pure functions, shared by the trades list and the stats page.
 */
import { instrumentOf } from './contracts';
import type { Direction } from './types';
import { minuteOfDay } from './time';
import { pnlIn, type TradeRow, type Unit } from './tradeRows';

export interface TradeFilter {
  from: string | null; // "YYYY-MM-DD", inclusive
  to: string | null; // "YYYY-MM-DD", inclusive
  /**
   * Entry time of day, "HH:mm" in the display timezone: entered at or after entryFrom and before
   * entryTo. A From later than To wraps past midnight (17:00 to 08:00 = the overnight session).
   */
  entryFrom: string | null;
  entryTo: string | null;
  /** Only the N most recent trades (by entry time) of those matching the other filters; null = all. */
  last: number | null;
  instruments: string[]; // e.g. ["NQ"], which covers NQ, MNQ and NNQ (see instrumentOf); empty = all
  direction: Direction | null;
  playbookIds: string[];
  gradeIds: string[];
  levelNameIds: string[]; // trades taken at any of these level names
  tagIds: string[];
  tagMode: 'any' | 'all';
  outcome: 'win' | 'loss' | null; // win: P&L > 0, loss: < 0 in the chosen unit (open trades excluded)
  review: 'reviewed' | 'unreviewed' | null; // the trade's "Reviewed" checkbox
  process: 'followed' | 'broken' | 'unrated' | null; // whether it followed its playbook (domain/process.ts)
}

/** Whether a trade's "Reviewed" checkbox is ticked. */
export const isReviewed = (row: TradeRow) => !!row.journal?.reviewedAt;

/**
 * The trades of the accounts chosen in the top bar's account switch, for every page.
 * Accounts that no longer have trades are dropped from the choice; none left = all accounts.
 */
export function selectAccounts(rows: TradeRow[], chosen: string[]): { rows: TradeRow[]; accounts: string[]; accountFilter: string[] } {
  const accounts = [...new Set(rows.map((r) => r.trade.account))].sort();
  const accountFilter = chosen.filter((a) => accounts.includes(a));
  return { rows: accountFilter.length ? rows.filter((r) => accountFilter.includes(r.trade.account)) : rows, accounts, accountFilter };
}

export const EMPTY_FILTER: TradeFilter = {
  from: null,
  to: null,
  entryFrom: null,
  entryTo: null,
  last: null,
  instruments: [],
  direction: null,
  playbookIds: [],
  gradeIds: [],
  levelNameIds: [],
  tagIds: [],
  tagMode: 'any',
  outcome: null,
  review: null,
  process: null,
};

/** "09:30" → 570, or null if it isn't a time. */
export function parseClock(text: string | null): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text ?? '');
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Whether a minute of the day is in [from, to), wrapping past midnight when from > to. A missing end is open. */
export function inTimeWindow(minute: number, from: number | null, to: number | null): boolean {
  if (from !== null && to !== null && from > to) return minute >= from || minute < to;
  return (from === null || minute >= from) && (to === null || minute < to);
}

/**
 * Filter rows. Winners/losers are judged in `unit` (points before fees, or net dollars).
 * The entry time filter needs the display timezone (refused without it, rather than guessed).
 */
export function applyFilter(rows: TradeRow[], f: TradeFilter, unit: Unit = 'dollars', timeZone?: string): TradeRow[] {
  const entryFrom = parseClock(f.entryFrom);
  const entryTo = parseClock(f.entryTo);
  const byTime = entryFrom !== null || entryTo !== null;
  if (byTime && !timeZone) throw new Error('The entry time filter needs the display timezone.');
  const matching = rows.filter((row) => {
    const pnl = pnlIn(row, unit);
    const t = row.trade;
    if (f.from && t.tradingDate < f.from) return false;
    if (f.to && t.tradingDate > f.to) return false;
    if (byTime && !inTimeWindow(minuteOfDay(t.entryTime, timeZone!), entryFrom, entryTo)) return false;
    if (f.instruments.length && !f.instruments.includes(instrumentOf(t.root))) return false;
    if (f.direction && t.direction !== f.direction) return false;
    if (f.playbookIds.length && !(row.playbookId && f.playbookIds.includes(row.playbookId))) return false;
    if (f.gradeIds.length && !(row.gradeId && f.gradeIds.includes(row.gradeId))) return false;
    if (f.levelNameIds.length && !f.levelNameIds.some((id) => row.levelNameIds.includes(id))) return false;
    if (f.tagIds.length) {
      const has = (id: string) => row.tagIds.includes(id);
      if (f.tagMode === 'all' ? !f.tagIds.every(has) : !f.tagIds.some(has)) return false;
    }
    if (f.outcome === 'win' && !(pnl !== null && pnl > 0)) return false;
    if (f.outcome === 'loss' && !(pnl !== null && pnl < 0)) return false;
    if (f.review && isReviewed(row) !== (f.review === 'reviewed')) return false;
    if (f.process && (row.process ?? 'unrated') !== f.process) return false;
    return true;
  });
  return f.last ? lastTrades(matching, f.last) : matching;
}

/** The `n` most recent rows by entry time, in their original order. */
function lastTrades(rows: TradeRow[], n: number): TradeRow[] {
  if (rows.length <= n) return rows;
  const keep = new Set([...rows].sort((a, b) => b.trade.entryTime.localeCompare(a.trade.entryTime) || b.trade.id.localeCompare(a.trade.id)).slice(0, n));
  return rows.filter((r) => keep.has(r));
}

/** A whole number of trades ≥ 1, or null. */
export function parseLast(text: string | null): number | null {
  if (!text || !/^\d+$/.test(text.trim())) return null;
  const n = Number(text);
  return n >= 1 ? n : null;
}

// ---------- URL query string ----------
// Lists are comma-separated: ?root=NQ,MNQ&tags=<id>,<id>&tagMode=all

const LIST_PARAMS = {
  instruments: 'instrument',
  playbookIds: 'playbook',
  gradeIds: 'grade',
  levelNameIds: 'level',
  tagIds: 'tags',
} as const;

export function filterToParams(f: TradeFilter, params = new URLSearchParams()): URLSearchParams {
  const set = (key: string, value: string | null) => (value ? params.set(key, value) : params.delete(key));
  set('from', f.from);
  set('to', f.to);
  set('entryFrom', f.entryFrom);
  set('entryTo', f.entryTo);
  set('last', f.last ? String(f.last) : null);
  set('dir', f.direction);
  set('outcome', f.outcome);
  set('review', f.review);
  set('process', f.process);
  set('tagMode', f.tagMode === 'all' ? 'all' : null);
  for (const [field, key] of Object.entries(LIST_PARAMS)) {
    set(key, f[field as keyof typeof LIST_PARAMS].join(','));
  }
  return params;
}

export function paramsToFilter(params: URLSearchParams): TradeFilter {
  const list = (key: string) => (params.get(key) ?? '').split(',').filter(Boolean);
  const oneOf = <T extends string>(key: string, allowed: readonly T[]): T | null => {
    const v = params.get(key);
    return allowed.includes(v as T) ? (v as T) : null;
  };
  const date = (key: string) => (/^\d{4}-\d{2}-\d{2}$/.test(params.get(key) ?? '') ? params.get(key) : null);
  const clock = (key: string) => (parseClock(params.get(key)) !== null ? params.get(key) : null);
  return {
    from: date('from'),
    to: date('to'),
    entryFrom: clock('entryFrom'),
    entryTo: clock('entryTo'),
    last: parseLast(params.get('last')),
    instruments: list(LIST_PARAMS.instruments),
    direction: oneOf('dir', ['long', 'short'] as const),
    playbookIds: list(LIST_PARAMS.playbookIds),
    gradeIds: list(LIST_PARAMS.gradeIds),
    levelNameIds: list(LIST_PARAMS.levelNameIds),
    tagIds: list(LIST_PARAMS.tagIds),
    tagMode: params.get('tagMode') === 'all' ? 'all' : 'any',
    outcome: oneOf('outcome', ['win', 'loss'] as const),
    review: oneOf('review', ['reviewed', 'unreviewed'] as const),
    process: oneOf('process', ['followed', 'broken', 'unrated'] as const),
  };
}

export function isFilterEmpty(f: TradeFilter): boolean {
  return filterToParams(f).toString() === '';
}

// ---------- sorting ----------

export type SortValue = string | number | null;

/**
 * Sort rows by a value taken from each row. Nulls always go last, whatever the direction.
 * Ties keep entry-time order (newest first), so the list never jumps around.
 */
export function sortRows(rows: TradeRow[], value: (row: TradeRow) => SortValue, dir: 'asc' | 'desc'): TradeRow[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va === null && vb === null) return compareNewestFirst(a, b);
    if (va === null) return 1;
    if (vb === null) return -1;
    const c = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb));
    return c !== 0 ? c * sign : compareNewestFirst(a, b);
  });
}

function compareNewestFirst(a: TradeRow, b: TradeRow): number {
  return a.trade.entryTime < b.trade.entryTime ? 1 : a.trade.entryTime > b.trade.entryTime ? -1 : 0;
}
