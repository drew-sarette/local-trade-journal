/** Expense totals, and trading P&L after expenses. Pure. Everything is in dollars. */
import type { TradeRow } from './tradeRows';
import type { Expense } from './types';

const cents = (x: number) => Math.round(x * 100) / 100;
const inRange = (date: string, from: string | null, to: string | null) => (!from || date >= from) && (!to || date <= to);

/** Live expenses paid from `from` to `to` (inclusive; null = open-ended), newest first. */
export function expensesIn(expenses: Expense[], from: string | null, to: string | null): Expense[] {
  return expenses
    .filter((e) => !e.deleted && inRange(e.date, from, to))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

export const totalOf = (expenses: Expense[]) => cents(expenses.reduce((sum, e) => sum + e.amount, 0));

/** Net P&L in dollars (after commissions) of the closed trades with a trading date in the range. */
export function tradingNet(rows: TradeRow[], from: string | null, to: string | null): number {
  let net = 0;
  for (const r of rows) if (r.trade.pnlNet !== null && inRange(r.trade.tradingDate, from, to)) net += r.trade.pnlNet;
  return cents(net);
}

export interface CategoryTotal {
  categoryId: string | null;
  count: number;
  total: number;
  /** Share of all the expenses' total, 0–1. */
  share: number;
}

/** Totals per category, largest first. */
export function totalsByCategory(expenses: Expense[]): CategoryTotal[] {
  const all = totalOf(expenses);
  const by = new Map<string | null, { count: number; total: number }>();
  for (const e of expenses) {
    const c = by.get(e.categoryId) ?? { count: 0, total: 0 };
    c.count++;
    c.total += e.amount;
    by.set(e.categoryId, c);
  }
  return [...by]
    .map(([categoryId, c]) => ({ categoryId, count: c.count, total: cents(c.total), share: all ? c.total / all : 0 }))
    .sort((a, b) => b.total - a.total);
}

export interface MonthTotal {
  month: string; // "YYYY-MM"
  tradingNet: number;
  expenses: number;
  /** Trading net P&L minus expenses. */
  afterExpenses: number;
}

/** Per month with trades or expenses, newest first. */
export function totalsByMonth(expenses: Expense[], rows: TradeRow[]): MonthTotal[] {
  const by = new Map<string, { tradingNet: number; expenses: number }>();
  const get = (month: string) => {
    let m = by.get(month);
    if (!m) by.set(month, (m = { tradingNet: 0, expenses: 0 }));
    return m;
  };
  for (const e of expenses) get(e.date.slice(0, 7)).expenses += e.amount;
  for (const r of rows) if (r.trade.pnlNet !== null) get(r.trade.tradingDate.slice(0, 7)).tradingNet += r.trade.pnlNet;
  return [...by]
    .map(([month, m]) => ({ month, tradingNet: cents(m.tradingNet), expenses: cents(m.expenses), afterExpenses: cents(m.tradingNet - m.expenses) }))
    .sort((a, b) => b.month.localeCompare(a.month));
}
