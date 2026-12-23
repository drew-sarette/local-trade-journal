/**
 * Expenses: trading costs outside the trades (subscriptions, market data, platform and broker
 * fees, courses…), entered by hand, one per payment. For a period: the total, by category and
 * by month, and the trading net P&L after them. All in dollars, whatever Points | $ shows.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router';
import { addExpense, deleteExpense, updateExpense, type ExpenseFields } from '../../db/expenses';
import { createNamed } from '../../db/lists';
import { db } from '../../db/schema';
import { monthStart } from '../../domain/dashboard';
import { expensesIn, totalOf, totalsByCategory, totalsByMonth, tradingNet } from '../../domain/expenses';
import { dateInZone } from '../../domain/time';
import type { Expense, ExpenseCategory } from '../../domain/types';
import QuickAddSelect from '../components/QuickAddSelect';
import Segmented from '../components/Segmented';
import StatTile from '../components/StatTile';
import { asText, toCsv } from '../csv';
import { downloadText } from '../download';
import { formatDate, formatMoney, pnlClass } from '../format';
import { useJournalData, useSettings, useUrlParams } from '../hooks';
import { pct } from '../statFormat';

type Preset = 'month' | 'year' | 'all';
const isDate = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

export default function ExpensesPage() {
  const data = useJournalData();
  const tz = useSettings().displayTimeZone;
  const today = dateInZone(new Date().toISOString(), tz);
  const loaded = useLiveQuery(async () => {
    const [expenses, categories] = await Promise.all([db.expenses.toArray(), db.expenseCategories.toArray()]);
    // Deleted categories too: expenses in one still show it.
    return { expenses, categories };
  }, []);

  // The period lives in the URL (?from=…&to=…, or ?period=all), so Back and bookmarks keep it. Default: this year.
  const [params, setUrl] = useUrlParams();
  const presets: Record<Preset, { from: string | null; to: string | null }> = {
    month: { from: monthStart(today), to: null },
    year: { from: `${today.slice(0, 4)}-01-01`, to: null },
    all: { from: null, to: null },
  };
  const custom = isDate(params.get('from')) || isDate(params.get('to'));
  const range = custom
    ? { from: isDate(params.get('from')) ? params.get('from') : null, to: isDate(params.get('to')) ? params.get('to') : null }
    : params.get('period') === 'all'
      ? presets.all
      : presets.year;
  const preset = (Object.keys(presets) as Preset[]).find((p) => presets[p].from === range.from && presets[p].to === range.to) ?? null;
  const setPreset = (p: Preset) => setUrl({ period: p === 'all' ? 'all' : null, from: p === 'month' ? presets.month.from : null, to: null });

  if (!data || !loaded) return <p className="muted">Loading…</p>;

  const categoryById = new Map(loaded.categories.map((c) => [c.id, c]));
  const categoryName = (id: string | null) => (id ? (categoryById.get(id)?.name ?? '?') : 'No category');
  const shown = expensesIn(loaded.expenses, range.from, range.to);
  const spent = totalOf(shown);
  const net = tradingNet(data.rows, range.from, range.to);
  const inRange = (date: string) => (!range.from || date >= range.from) && (!range.to || date <= range.to);
  const months = totalsByMonth(
    shown,
    data.rows.filter((r) => inRange(r.trade.tradingDate)),
  );

  function exportCsv() {
    const csv = toCsv(shown, [
      ['Date', (e) => e.date],
      ['Category', (e) => asText(categoryName(e.categoryId))],
      ['Description', (e) => asText(e.description)],
      ['Amount ($)', (e) => e.amount],
    ]);
    downloadText(`expenses-${today}.csv`, csv, 'text/csv');
  }

  return (
    <div className="stack">
      <div className="row spread">
        <h1>Expenses</h1>
        <button type="button" onClick={exportCsv} disabled={shown.length === 0} title={shown.length ? 'Download the expenses of this period' : 'No expenses in this period'}>
          Export CSV
        </button>
      </div>
      <p className="muted">
        What trading costs you outside the trades: subscriptions, market data, platform and broker fees, prop firm fees, courses… Enter
        each payment. Commissions on trades are already in their net P&L, so don’t add them here.
      </p>

      <section className="card stack-tight">
        <h2>Add an expense</h2>
        <ExpenseForm
          key="new"
          initial={{ date: today, amount: 0, categoryId: null, description: '' }}
          categories={loaded.categories}
          submitLabel="Add expense"
          onSubmit={(f) => addExpense(db, f)}
          resetAfter
        />
      </section>

      <div className="row wrap">
        <Segmented
          options={[
            { value: 'month', label: 'This month' },
            { value: 'year', label: 'This year' },
            { value: 'all', label: 'All time' },
          ]}
          value={preset}
          onChange={setPreset}
        />
        <label className="row">
          From
          <input type="date" value={range.from ?? ''} onChange={(e) => setUrl({ period: null, from: e.target.value || null, to: range.to })} />
        </label>
        <label className="row">
          To
          <input type="date" value={range.to ?? ''} onChange={(e) => setUrl({ period: null, from: range.from, to: e.target.value || null })} />
        </label>
      </div>

      <div className="tiles">
        <StatTile label="Expenses" value={formatMoney(spent)} sub={`${shown.length} payment${shown.length === 1 ? '' : 's'}`} />
        <StatTile label="Trading net P&L" value={<span className={pnlClass(net)}>{formatMoney(net)}</span>} sub="closed trades, after commissions" />
        <StatTile label="After expenses" value={<span className={pnlClass(net - spent)}>{formatMoney(Math.round((net - spent) * 100) / 100)}</span>} sub="trading net P&L − expenses" />
      </div>
      {data.accountFilter.length > 0 && (
        <p className="muted small">
          Trading P&L is for the accounts picked in the top bar. Expenses aren’t tied to an account, so all of them count.
        </p>
      )}

      {shown.length > 0 && (
        <div className="expense-summaries">
          <section className="card stack-tight">
            <h2>By category</h2>
            <div className="table-scroll">
              <table className="table compact">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th className="num">Payments</th>
                    <th className="num">Total</th>
                    <th className="num">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {totalsByCategory(shown).map((c) => (
                    <tr key={c.categoryId ?? 'none'}>
                      <td>{categoryName(c.categoryId)}</td>
                      <td className="num">{c.count}</td>
                      <td className="num">{formatMoney(c.total)}</td>
                      <td className="num">{pct(c.share)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="card stack-tight">
            <h2>By month</h2>
            <div className="table-scroll">
              <table className="table compact">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th className="num">Trading net</th>
                    <th className="num">Expenses</th>
                    <th className="num">After expenses</th>
                  </tr>
                </thead>
                <tbody>
                  {months.map((m) => (
                    <tr key={m.month}>
                      <td>{formatMonth(m.month)}</td>
                      <td className={`num ${pnlClass(m.tradingNet)}`}>{formatMoney(m.tradingNet)}</td>
                      <td className="num">{formatMoney(m.expenses)}</td>
                      <td className={`num ${pnlClass(m.afterExpenses)}`}>{formatMoney(m.afterExpenses)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      <section className="card stack-tight">
        <div className="row spread">
          <h2>Payments</h2>
          <Link className="small" to="/settings/expense-categories">
            Edit categories
          </Link>
        </div>
        {shown.length === 0 ? (
          <p className="muted small">No expenses in this period.</p>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Category</th>
                  <th>Description</th>
                  <th className="num">Amount</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((e) => (
                  <ExpenseRow key={e.id} expense={e} categories={loaded.categories} categoryName={categoryName} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/** "2026-12" → "Dec 2026". */
function formatMonth(month: string): string {
  return new Date(`${month}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function ExpenseRow({ expense, categories, categoryName }: { expense: Expense; categories: ExpenseCategory[]; categoryName: (id: string | null) => string }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <tr>
        <td colSpan={5}>
          <ExpenseForm
            initial={expense}
            categories={categories}
            submitLabel="Save"
            onSubmit={async (f) => {
              await updateExpense(db, expense.id, f);
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        </td>
      </tr>
    );
  }
  return (
    <tr>
      <td>{formatDate(expense.date)}</td>
      <td>{categoryName(expense.categoryId)}</td>
      <td>{expense.description}</td>
      <td className="num">{formatMoney(expense.amount)}</td>
      <td className="row tight">
        <button type="button" className="link" onClick={() => setEditing(true)}>
          Edit
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            if (confirm(`Delete this ${formatMoney(expense.amount)} expense of ${formatDate(expense.date)}?`)) void deleteExpense(db, expense.id);
          }}
        >
          Delete
        </button>
      </td>
    </tr>
  );
}

interface FormProps {
  initial: ExpenseFields;
  categories: ExpenseCategory[];
  submitLabel: string;
  onSubmit: (fields: ExpenseFields) => Promise<unknown>;
  onCancel?: () => void;
  /** Clear the amount and description after saving (the add form), keeping the date and category for the next one. */
  resetAfter?: boolean;
}

/** The fields of an expense: adding one, or editing one in the list. */
function ExpenseForm({ initial, categories, submitLabel, onSubmit, onCancel, resetAfter = false }: FormProps) {
  const [fields, setFields] = useState<ExpenseFields>({ ...initial });
  const [amount, setAmount] = useState(initial.amount ? String(initial.amount) : '');
  const [error, setError] = useState<string | null>(null);
  // Deleted categories are left out, except the one this expense already has.
  const options = categories
    .filter((c) => !c.deleted || c.id === fields.categoryId)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => ({ value: c.id, label: c.deleted ? `${c.name} (deleted)` : c.name }));

  async function submit() {
    try {
      await onSubmit({ ...fields, amount: amount.trim() === '' ? NaN : Number(amount) });
      setError(null);
      if (resetAfter) {
        setFields((f) => ({ ...f, description: '' }));
        setAmount('');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <form
      className="expense-form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <label className="stack-tight">
        Date paid
        <input type="date" value={fields.date} onChange={(e) => setFields({ ...fields, date: e.target.value })} required />
      </label>
      <label className="stack-tight">
        Category
        <QuickAddSelect
          options={options}
          value={fields.categoryId}
          onChange={(categoryId) => setFields({ ...fields, categoryId })}
          onCreate={(name) => createNamed(db, 'expenseCategories', name)}
          emptyLabel="No category"
          newLabel="+ New category…"
        />
      </label>
      <label className="stack-tight grow">
        Description
        <input type="text" value={fields.description} placeholder="e.g. Market data, December" onChange={(e) => setFields({ ...fields, description: e.target.value })} />
      </label>
      <label className="stack-tight">
        Amount ($)
        <input type="number" inputMode="decimal" min={0} step="any" value={amount} placeholder="e.g. 39.99" onChange={(e) => setAmount(e.target.value)} required />
      </label>
      <div className="row tight">
        <button type="submit">{submitLabel}</button>
        {onCancel && (
          <button type="button" className="link" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
      {error && <span className="loss small">{error}</span>}
    </form>
  );
}
