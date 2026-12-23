import { useMemo, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { isReviewed, sortRows, type SortValue } from '../../domain/filters';
import { excursionIn, pnlIn, type TradeRow, type Unit } from '../../domain/tradeRows';
import { formatInZone } from '../../domain/time';
import { formatAmount, formatDate, formatPrice, formatR, pnlClass } from '../format';
import { useWindowedRows } from '../useWindowedRows';
import type { JournalData } from '../hooks';
import TagChip from './TagChip';

/** One table column: how to show it and (optionally) what value to sort by. */
export interface Column {
  id: string;
  label: string;
  /** Header tooltip, when the label is just a symbol. */
  title?: string;
  numeric?: boolean;
  sortValue?: (row: TradeRow) => SortValue;
  render: (row: TradeRow) => ReactNode;
}

export function buildColumns(data: JournalData, timeZone: string, unit: Unit): Column[] {
  const pts = unit === 'points';
  const time = (iso: string | null) => (iso ? formatInZone(iso, timeZone, 'HH:mm:ss') : '');
  return [
    {
      id: 'reviewed',
      label: '✓',
      title: 'Reviewed',
      sortValue: (r) => (isReviewed(r) ? 1 : 0),
      render: (r) => (isReviewed(r) ? <ReviewedMark /> : null),
    },
    { id: 'date', label: 'Date', sortValue: (r) => r.trade.entryTime, render: (r) => formatDate(r.trade.tradingDate) },
    { id: 'contract', label: 'Instrument', sortValue: (r) => r.trade.symbol, render: (r) => r.trade.symbol },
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
      label: pts ? 'P&L (pts)' : 'Net P&L',
      numeric: true,
      sortValue: (r) => pnlIn(r, unit),
      render: (r) => <span className={pnlClass(pnlIn(r, unit))}>{formatAmount(pnlIn(r, unit), unit)}</span>,
    },
    { id: 'r', label: 'R', numeric: true, sortValue: (r) => r.r, render: (r) => <span className={pnlClass(r.r)}>{formatR(r.r)}</span> },
    {
      id: 'mae',
      label: pts ? 'MAE (pts)' : 'MAE ($)',
      numeric: true,
      sortValue: (r) => excursionIn(r, 'mae', unit),
      render: (r) => formatAmount(excursionIn(r, 'mae', unit), unit, false),
    },
    {
      id: 'mfe',
      label: pts ? 'MFE (pts)' : 'MFE ($)',
      numeric: true,
      sortValue: (r) => excursionIn(r, 'mfe', unit),
      render: (r) => formatAmount(excursionIn(r, 'mfe', unit), unit, false),
    },
    {
      id: 'playbook',
      label: 'Playbook',
      sortValue: (r) => (r.playbookId ? (data.playbookById.get(r.playbookId)?.name ?? null) : null),
      render: (r) => (r.playbookId ? data.playbookById.get(r.playbookId)?.name : ''),
    },
    {
      id: 'process',
      label: 'Process',
      // Followed first, then broken; trades not rated yet go last.
      sortValue: (r) => (r.process === 'followed' ? 0 : r.process === 'broken' ? 1 : null),
      render: (r) => <ProcessMark row={r} />,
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
      // The trade's own tags, then its day's tags (faded).
      render: (r) => [
        ...r.ownTagIds.map((id) => {
          const tag = data.tagById.get(id);
          return tag ? <TagChip key={id} tag={tag} categoryById={data.categoryById} /> : null;
        }),
        ...r.dayTagIds.map((id) => {
          const tag = data.tagById.get(id);
          return tag ? (
            <span key={`day-${id}`} className="inherited-tag" title="Day tag: from the day journal">
              <TagChip tag={tag} categoryById={data.categoryById} />
            </span>
          ) : null;
        }),
      ],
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
  unit: Unit;
  /** If given, rows are sorted by this column and headers are clickable. Otherwise rows are shown as given. */
  sort?: SortState;
  onSort?: (next: SortState) => void;
  /** Column ids to leave out, e.g. ["date"] on a single day. */
  hide?: string[];
  emptyText?: string;
}

/** The check mark shown for a reviewed trade or day. */
export function ReviewedMark() {
  return (
    <span className="reviewed-mark" title="Reviewed" aria-label="Reviewed">
      ✓
    </span>
  );
}

/** The rows in the order the table shows them for `sort` (also used by the CSV export). */
export function sortTradeRows(rows: TradeRow[], columns: Column[], sort: SortState): TradeRow[] {
  const column = columns.find((c) => c.id === sort.id && c.sortValue) ?? columns.find((c) => c.sortValue);
  return column?.sortValue ? sortRows(rows, column.sortValue, sort.order) : rows;
}

/**
 * The trades table, shared by the trades list and the day view. Click a row to open the trade.
 * A long list draws only the rows near the screen as you scroll (useWindowedRows): all of
 * them are still in it, for sorting, and the page scrolls through every one.
 */
export default function TradesTable({ rows, data, timeZone, unit, sort, onSort, hide = [], emptyText }: Props) {
  const navigate = useNavigate();
  const columns = buildColumns(data, timeZone, unit).filter((c) => !hide.includes(c.id));
  const sortColumn = sort ? (columns.find((c) => c.id === sort.id && c.sortValue) ?? columns[0]) : null;
  // Sorting is cached; it only redoes when the rows, the sort or what the columns show changes.
  const shown = useMemo(
    () => (sort ? sortTradeRows(rows, columns, sort) : rows),
    // sortColumn is rebuilt each render; its id (with data, unit and timeZone) says what it sorts by.
    [rows, sortColumn?.id, sort?.order, data, unit, timeZone],
  );

  const win = useWindowedRows(shown.length);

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
              <th key={col.id} className={col.numeric ? 'num' : ''} title={col.title}>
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
        <tbody ref={win.bodyRef}>
          {win.padTop > 0 && <SpacerRow height={win.padTop} columns={columns.length} />}
          {shown.slice(win.start, win.end).map((row) => (
            <tr key={row.trade.id} className="clickable" onClick={() => navigate(`/trades/${row.trade.id}`)}>
              {columns.map((col) => (
                <td key={col.id} className={col.numeric ? 'num' : ''}>
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
          {win.padBottom > 0 && <SpacerRow height={win.padBottom} columns={columns.length} />}
        </tbody>
      </table>
      {shown.length === 0 && emptyText && <p className="muted">{emptyText}</p>}
    </div>
  );
}

/** Stands in for the rows not drawn above or below the screen, so the page keeps its full height. */
function SpacerRow({ height, columns }: { height: number; columns: number }) {
  return (
    <tr className="spacer" aria-hidden="true">
      <td colSpan={columns} style={{ height, padding: 0, border: 'none' }} />
    </tr>
  );
}

/** A trade's process: ✓ followed its playbook, ✗ didn't (with what was skipped on hover), blank when not rated. */
export function ProcessMark({ row }: { row: TradeRow }) {
  if (row.process === 'followed') return <span className="process-mark followed" title="Followed its playbook: every checklist item ticked">✓ Followed</span>;
  if (row.process !== 'broken') return null;
  const why = row.playbookId ? `Skipped: ${row.skippedItems.map((i) => i.label).join(', ')}` : 'No playbook chosen';
  return (
    <span className="process-mark broken" title={why}>
      ✗ {row.playbookId ? `${row.skippedItems.length} skipped` : 'No playbook'}
    </span>
  );
}
