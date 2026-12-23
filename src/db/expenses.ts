/** Expenses: added, edited and deleted by hand on the Expenses page. Deleting is a soft delete, for sync. */
import { newBase, nowIso } from '../domain/ids';
import type { Expense } from '../domain/types';
import type { JournalDB } from './schema';

/** The fields of an expense the user fills in. */
export type ExpenseFields = Pick<Expense, 'date' | 'amount' | 'categoryId' | 'description'>;

/** The fields, tidied, or an Error with a readable message. */
export function checkExpense(f: ExpenseFields): ExpenseFields {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) throw new Error('Pick the date it was paid.');
  if (!Number.isFinite(f.amount) || f.amount <= 0) throw new Error('The amount must be more than $0.');
  return { ...f, amount: Math.round(f.amount * 100) / 100, description: f.description.trim() };
}

export async function addExpense(db: JournalDB, fields: ExpenseFields): Promise<string> {
  const expense: Expense = { ...newBase(), ...checkExpense(fields) };
  await db.expenses.add(expense);
  return expense.id;
}

export async function updateExpense(db: JournalDB, id: string, fields: ExpenseFields): Promise<void> {
  await db.expenses.update(id, { ...checkExpense(fields), updatedAt: nowIso() });
}

export async function deleteExpense(db: JournalDB, id: string): Promise<void> {
  await db.expenses.update(id, { deleted: true, updatedAt: nowIso() });
}
