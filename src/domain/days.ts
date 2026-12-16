/** Per-day summaries. Pure. */
import { pnlIn, type TradeRow, type Unit } from './tradeRows';

export interface DaySummary {
  date: string; // "YYYY-MM-DD"
  trades: number;
  wins: number;
  losses: number;
  /** Sum of P&L of closed trades, in the chosen unit. */
  net: number;
  fees: number;
  openTrades: number;
}

/**
 * Summaries for every date that has trades, plus `extraDates` (days with only notes,
 * tags or levels). Newest first.
 */
export function summarizeDays(rows: TradeRow[], extraDates: Iterable<string> = [], unit: Unit = 'dollars'): DaySummary[] {
  const byDate = new Map<string, DaySummary>();
  const get = (date: string) => {
    let s = byDate.get(date);
    if (!s) {
      s = { date, trades: 0, wins: 0, losses: 0, net: 0, fees: 0, openTrades: 0 };
      byDate.set(date, s);
    }
    return s;
  };

  for (const row of rows) {
    const s = get(row.trade.tradingDate);
    const pnl = pnlIn(row, unit);
    s.trades++;
    s.fees += row.trade.fees;
    if (pnl === null) s.openTrades++;
    else {
      s.net += pnl;
      if (pnl > 0) s.wins++;
      if (pnl < 0) s.losses++;
    }
  }
  for (const date of extraDates) get(date);

  // Round sums once at the end to avoid floating-point leftovers.
  return [...byDate.values()]
    .map((s) => ({ ...s, net: Math.round(s.net * 100) / 100, fees: Math.round(s.fees * 100) / 100 }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

/** The nearest earlier and later dates in `dates` (any order) around `date`. */
export function adjacentDates(dates: string[], date: string): { prev: string | null; next: string | null } {
  let prev: string | null = null;
  let next: string | null = null;
  for (const d of dates) {
    if (d < date && (prev === null || d > prev)) prev = d;
    if (d > date && (next === null || d < next)) next = d;
  }
  return { prev, next };
}
