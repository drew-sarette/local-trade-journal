import { useMemo } from 'react';
import { Link } from 'react-router';
import { applyFilter, filterToParams } from '../../domain/filters';
import Breadcrumbs, { useRememberListUrl } from '../components/Breadcrumbs';
import MenuLink from '../components/MenuLink';
import FilterBar from '../components/FilterBar';
import TradesTable, { buildColumns, sortTradeRows, type SortState } from '../components/TradesTable';
import { dateInZone } from '../../domain/time';
import { downloadText } from '../download';
import { tradesCsv } from '../tradesCsv';
import { pnlIn } from '../../domain/tradeRows';
import { formatAmount, pnlClass } from '../format';
import { useJournalData, useSettings, useTradeFilter, useUnit, useUrlParams } from '../hooks';

export default function TradesPage() {
  const data = useJournalData();
  const settings = useSettings();
  const [filter, setFilter] = useTradeFilter();
  const [params, setUrl] = useUrlParams();
  const [unit] = useUnit();
  useRememberListUrl(); // so the "Trades" breadcrumb returns to this filtered list
  // Cached: re-sorting doesn't re-filter.
  const filtered = useMemo(() => (data ? applyFilter(data.rows, filter, unit, settings.displayTimeZone) : []), [data, filter, unit, settings.displayTimeZone]);

  if (!data) return <p className="muted">Loading…</p>;

  if (data.rows.length === 0) {
    return (
      <div className="stack">
        <Breadcrumbs />
        <h1>Trades</h1>
        <p className="muted">
          No trades yet. <Link to="/import">Import your fills</Link> to get started, or <Link to="/trades/new">log a trade by hand</Link>.
        </p>
      </div>
    );
  }

  // Sort state lives in the URL too (?sort=pnl&order=asc), like the filter, so the browser's
  // Back button returns to the same list. Default: newest first.
  const sort: SortState = { id: params.get('sort') ?? 'date', order: params.get('order') === 'asc' ? 'asc' : 'desc' };
  const setSort = (next: SortState) => setUrl({ sort: next.id, order: next.order });

  const total = Math.round(filtered.reduce((sum, r) => sum + (pnlIn(r, unit) ?? 0), 0) * 100) / 100;

  return (
    <div className="stack">
      <Breadcrumbs />
      <div className="row spread">
        <h1>{filter.review === 'unreviewed' ? 'To review' : 'All trades'}</h1>
        <div className="row">
          <span className="muted">
            {filtered.length} of {data.rows.length} trades · {unit === 'points' ? 'P&L' : 'Net'}{' '}
            <strong className={pnlClass(total)}>{formatAmount(total, unit)}</strong>
          </span>
          <MenuLink to={`/stats?${filterToParams(filter).toString()}`} sameFilters />
          <button
            type="button"
            disabled={filtered.length === 0}
            title="Download the trades in this list (filters, accounts and sort as shown) as a CSV file for a spreadsheet"
            onClick={() => {
              const rows = sortTradeRows(filtered, buildColumns(data, settings.displayTimeZone, unit), sort);
              const today = dateInZone(new Date().toISOString(), settings.displayTimeZone);
              downloadText(`trades-${today}.csv`, tradesCsv(rows, data, settings.displayTimeZone), 'text/csv');
            }}
          >
            Export CSV
          </button>
          <Link to="/trades/new" className="button">
            + Log a trade
          </Link>
        </div>
      </div>

      <FilterBar data={data} filter={filter} onChange={setFilter} />

      <TradesTable
        rows={filtered}
        data={data}
        timeZone={settings.displayTimeZone}
        unit={unit}
        sort={sort}
        onSort={setSort}
        emptyText="No trades match these filters."
      />
    </div>
  );
}
