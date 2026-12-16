/** Per-day summaries. Pure. */
import type { TradeRow } from './tradeRows';

export interface DaySummary {
  date: string; // "YYYY-MM-DD"
  trades: number;
  wins: number;
  losses: number;
  /** Sum of net P&L of closed trades. */
  net: number;
  fees: number;
  openTrades: number;
}

/**
 * Summaries for every date that has trades, plus `extraDates` (days with only notes,
 * tags or levels). Newest first.
 */
export function summarizeDays(rows: TradeRow[], extraDates: Iterable<string> = []): DaySummary[] {
  const byDate = new Map<string, DaySummary>();
  const get = (date: string) => {
    let s = byDate.get(date);
    if (!s) {
      s = { date, trades: 0, wins: 0, losses: 0, net: 0, fees: 0, openTrades: 0 };
      byDate.set(date, s);
    }
    return s;
  };

  for (const { trade } of rows) {
    const s = get(trade.tradingDate);
    s.trades++;
    s.fees += trade.fees;
    if (trade.pnlNet === null) s.openTrades++;
    else {
      s.net += trade.pnlNet;
      if (trade.pnlNet > 0) s.wins++;
      if (trade.pnlNet < 0) s.losses++;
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
