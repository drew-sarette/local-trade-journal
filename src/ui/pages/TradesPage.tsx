import type { ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { applyFilter, sortRows, type SortValue } from '../../domain/filters';
import type { TradeRow } from '../../domain/tradeRows';
import { formatInZone } from '../../domain/time';
import FilterBar from '../components/FilterBar';
import TagChip from '../components/TagChip';
import { formatDate, formatMoney, formatPrice, formatR, pnlClass } from '../format';
import { useJournalData, useSettings, useTradeFilter, type JournalData } from '../hooks';

/** One table column: how to show it and (optionally) what value to sort by. */
interface Column {
  id: string;
  label: string;
  numeric?: boolean;
  sortValue?: (row: TradeRow) => SortValue;
  render: (row: TradeRow) => ReactNode;
}

function buildColumns(data: JournalData, timeZone: string): Column[] {
  const time = (iso: string | null) => (iso ? formatInZone(iso, timeZone, 'HH:mm:ss') : '');
  return [
    { id: 'date', label: 'Date', sortValue: (r) => r.trade.entryTime, render: (r) => formatDate(r.trade.tradingDate) },
    { id: 'contract', label: 'Contract', sortValue: (r) => r.trade.symbol, render: (r) => r.trade.symbol },
    {
      id: 'dir',
      label: 'Dir',
      sortValue: (r) => r.trade.direction,
      render: (r) => <span className={`dir dir-${r.trade.direction}`}>{r.trade.direction === 'long' ? 'Long' : 'Short'}</span>,
    },
    { id: 'qty', label: 'Qty', numeric: true, sortValue: (r) => r.trade.totalQty, render: (r) => r.trade.totalQty },
    { id: 'entryTime', label: 'Entry', sortValue: (r) => r.trade.entryTime, render: (r) => time(r.trade.entryTime) },
    {
      id: 'exitTime',
      label: 'Exit',
      sortValue: (r) => r.trade.exitTime,
      render: (r) => (r.trade.status === 'open' ? <span className="badge">Open</span> : time(r.trade.exitTime)),
    },
    { id: 'entryPrice', label: 'Entry price', numeric: true, sortValue: (r) => r.trade.avgEntry, render: (r) => formatPrice(r.trade.avgEntry) },
    { id: 'exitPrice', label: 'Exit price', numeric: true, sortValue: (r) => r.trade.avgExit, render: (r) => formatPrice(r.trade.avgExit) },
    {
      id: 'pnl',
      label: 'Net P&L',
      numeric: true,
      sortValue: (r) => r.trade.pnlNet,
      render: (r) => <span className={pnlClass(r.trade.pnlNet)}>{formatMoney(r.trade.pnlNet)}</span>,
    },
    { id: 'r', label: 'R', numeric: true, sortValue: (r) => r.r, render: (r) => <span className={pnlClass(r.r)}>{formatR(r.r)}</span> },
    { id: 'mae', label: 'MAE', numeric: true, sortValue: (r) => r.maeDollars, render: (r) => formatMoney(r.maeDollars) },
    { id: 'mfe', label: 'MFE', numeric: true, sortValue: (r) => r.mfeDollars, render: (r) => formatMoney(r.mfeDollars) },
    {
      id: 'setup',
      label: 'Setup',
      sortValue: (r) => (r.setupId ? (data.setupById.get(r.setupId)?.name ?? null) : null),
      render: (r) => (r.setupId ? data.setupById.get(r.setupId)?.name : ''),
    },
    {
      id: 'grade',
      label: 'Grade',
      sortValue: (r) => (r.gradeId ? (data.gradeById.get(r.gradeId)?.sortOrder ?? null) : null),
      render: (r) => (r.gradeId ? data.gradeById.get(r.gradeId)?.label : ''),
    },
    {
      id: 'tags',
      label: 'Tags',
      render: (r) =>
        r.tagIds.map((id) => {
          const tag = data.tagById.get(id);
          return tag ? <TagChip key={id} tag={tag} categoryById={data.categoryById} /> : null;
        }),
    },
  ];
}

export default function TradesPage() {
  const data = useJournalData();
  const settings = useSettings();
  const [filter, setFilter] = useTradeFilter();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();

  if (!data) return <p className="muted">Loading…</p>;

  if (data.rows.length === 0) {
    return (
      <div className="stack">
        <h1>Trades</h1>
        <p className="muted">
          No trades yet. <Link to="/import">Import a Tradovate Fills CSV</Link> to get started.
        </p>
      </div>
    );
  }

  const columns = buildColumns(data, settings.displayTimeZone);
  // Sort state lives in the URL too (?sort=pnl&order=asc). Default: newest first.
  const sortId = params.get('sort') ?? 'date';
  const order = params.get('order') === 'asc' ? 'asc' : 'desc';
  const sortColumn = columns.find((c) => c.id === sortId && c.sortValue) ?? columns[0];

  const filtered = applyFilter(data.rows, filter);
  const rows = sortRows(filtered, sortColumn.sortValue!, order);
  const closed = filtered.filter((r) => r.trade.pnlNet !== null);
  const totalNet = closed.reduce((sum, r) => sum + r.trade.pnlNet!, 0);

  function sortBy(col: Column) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        // Clicking the current column flips the order; a new column starts descending.
        const nextOrder = col.id === sortColumn.id && order === 'desc' ? 'asc' : 'desc';
        next.set('sort', col.id);
        next.set('order', nextOrder);
        return next;
      },
      { replace: true },
    );
  }

  return (
    <div className="stack">
      <div className="row spread">
        <h1>Trades</h1>
        <div className="muted">
          {filtered.length} of {data.rows.length} trades · Net{' '}
          <strong className={pnlClass(totalNet)}>{formatMoney(totalNet)}</strong>
        </div>
      </div>

      <FilterBar data={data} filter={filter} onChange={setFilter} />

      <div className="table-scroll">
        <table className="table trades">
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col.id} className={col.numeric ? 'num' : ''}>
                  {col.sortValue ? (
                    <button type="button" className="sort" onClick={() => sortBy(col)}>
                      {col.label}
                      {col.id === sortColumn.id ? (order === 'asc' ? ' ▲' : ' ▼') : ''}
                    </button>
                  ) : (
                    col.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.trade.id}
                className="clickable"
                // The filter is in this page's URL, so the browser's Back button returns to the same list.
                onClick={() => navigate(`/trades/${row.trade.id}`)}
              >
                {columns.map((col) => (
                  <td key={col.id} className={col.numeric ? 'num' : ''}>
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="muted">No trades match these filters.</p>}
      </div>
    </div>
  );
}
