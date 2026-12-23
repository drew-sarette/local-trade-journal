import { describe, expect, it } from 'vitest';
import { expensesIn, totalOf, totalsByCategory, totalsByMonth, tradingNet } from './expenses';
import type { TradeRow } from './tradeRows';
import type { Expense } from './types';

const expense = (id: string, date: string, amount: number, categoryId: string | null = 'subs', deleted = false): Expense => ({
  id,
  date,
  amount,
  categoryId,
  description: '',
  createdAt: id,
  updatedAt: id,
  deleted,
});
const row = (tradingDate: string, pnlNet: number | null) => ({ trade: { tradingDate, pnlNet } }) as TradeRow;

const expenses = [
  expense('a', '2026-11-03', 39.99),
  expense('b', '2026-12-01', 39.99),
  expense('c', '2026-12-10', 120, 'edu'),
  expense('d', '2026-12-11', 500, 'edu', true), // deleted
  expense('e', '2026-12-20', 0.1, null),
];
const rows = [row('2026-11-20', 300), row('2026-12-05', -50.5), row('2026-12-06', null)];

describe('expenses', () => {
  it('picks the live expenses of a period, newest first', () => {
    expect(expensesIn(expenses, '2026-12-01', null).map((e) => e.id)).toEqual(['e', 'c', 'b']);
    expect(expensesIn(expenses, null, '2026-11-30').map((e) => e.id)).toEqual(['a']);
  });

  it('totals to the cent', () => expect(totalOf(expensesIn(expenses, null, null))).toBe(200.08));

  it('trading net counts closed trades in the period', () => {
    expect(tradingNet(rows, '2026-12-01', null)).toBe(-50.5);
    expect(tradingNet(rows, null, null)).toBe(249.5);
  });

  it('groups by category, largest first, with shares', () => {
    const by = totalsByCategory(expensesIn(expenses, null, null));
    expect(by.map((c) => [c.categoryId, c.count, c.total])).toEqual([
      ['edu', 1, 120],
      ['subs', 2, 79.98],
      [null, 1, 0.1],
    ]);
    expect(by[0].share).toBeCloseTo(120 / 200.08);
  });

  it('by month: trading net, expenses and what is left, newest first', () => {
    expect(totalsByMonth(expensesIn(expenses, null, null), rows)).toEqual([
      { month: '2026-12', tradingNet: -50.5, expenses: 160.09, afterExpenses: -210.59 },
      { month: '2026-11', tradingNet: 300, expenses: 39.99, afterExpenses: 260.01 },
    ]);
  });
});
