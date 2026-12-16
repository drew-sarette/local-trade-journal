import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { sortRows, type SortValue } from '../../domain/filters';
import type { TradeRow } from '../../domain/tradeRows';
import { formatInZone } from '../../domain/time';
import { formatDate, formatMoney, formatPrice, formatR, pnlClass } from '../format';
import type { JournalData } from '../hooks';
import TagChip from './TagChip';

/** One table column: how to show it and (optionally) what value to sort by. */
export interface Column {
  id: string;
  label: string;
  numeric?: boolean;
  sortValue?: (row: TradeRow) => SortValue;
  render: (row: TradeRow) => ReactNode;
}

export function buildColumns(data: JournalData, timeZone: string): Column[] {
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

export interface SortState {
  id: string;
  order: 'asc' | 'desc';
}

interface Props {
  rows: TradeRow[];
  data: JournalData;
  timeZone: string;
  /** If given, rows are sorted by this column and headers are clickable. Otherwise rows are shown as given. */
  sort?: SortState;
  onSort?: (next: SortState) => void;
  /** Column ids to leave out, e.g. ["date"] on a single day. */
  hide?: string[];
  emptyText?: string;
}

/** The trades table, shared by the trades list and the day view. Click a row to open the trade. */
export default function TradesTable({ rows, data, timeZone, sort, onSort, hide = [], emptyText }: Props) {
  const navigate = useNavigate();
  const columns = buildColumns(data, timeZone).filter((c) => !hide.includes(c.id));
  const sortColumn = sort ? (columns.find((c) => c.id === sort.id && c.sortValue) ?? columns[0]) : null;
  const shown = sort && sortColumn?.sortValue ? sortRows(rows, sortColumn.sortValue, sort.order) : rows;

  function clickHeader(col: Column) {
    if (!sort || !onSort) return;
    // Clicking the current column flips the order; a new column starts descending.
    onSort({ id: col.id, order: col.id === sortColumn?.id && sort.order === 'desc' ? 'asc' : 'desc' });
  }

  return (
    <div className="table-scroll">
      <table className="table trades">
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.id} className={col.numeric ? 'num' : ''}>
                {sort && onSort && col.sortValue ? (
                  <button type="button" className="sort" onClick={() => clickHeader(col)}>
                    {col.label}
                    {col.id === sortColumn?.id ? (sort.order === 'asc' ? ' ▲' : ' ▼') : ''}
                  </button>
                ) : (
                  col.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => (
            <tr key={row.trade.id} className="clickable" onClick={() => navigate(`/trades/${row.trade.id}`)}>
              {columns.map((col) => (
                <td key={col.id} className={col.numeric ? 'num' : ''}>
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {shown.length === 0 && emptyText && <p className="muted">{emptyText}</p>}
    </div>
  );
}
