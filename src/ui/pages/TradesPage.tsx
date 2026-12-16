import { Link, useSearchParams } from 'react-router';
import { applyFilter, filterToParams } from '../../domain/filters';
import FilterBar from '../components/FilterBar';
import TradesTable, { type SortState } from '../components/TradesTable';
import { formatMoney, pnlClass } from '../format';
import { useJournalData, useSettings, useTradeFilter } from '../hooks';

export default function TradesPage() {
  const data = useJournalData();
  const settings = useSettings();
  const [filter, setFilter] = useTradeFilter();
  const [params, setParams] = useSearchParams();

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

  // Sort state lives in the URL too (?sort=pnl&order=asc), like the filter, so the browser's
  // Back button returns to the same list. Default: newest first.
  const sort: SortState = { id: params.get('sort') ?? 'date', order: params.get('order') === 'asc' ? 'asc' : 'desc' };
  const setSort = (next: SortState) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.set('sort', next.id);
        p.set('order', next.order);
        return p;
      },
      { replace: true },
    );

  const filtered = applyFilter(data.rows, filter);
  const totalNet = filtered.reduce((sum, r) => sum + (r.trade.pnlNet ?? 0), 0);

  return (
    <div className="stack">
      <div className="row spread">
        <h1>Trades</h1>
        <div className="row">
          <span className="muted">
            {filtered.length} of {data.rows.length} trades · Net{' '}
            <strong className={pnlClass(totalNet)}>{formatMoney(totalNet)}</strong>
          </span>
          <Link to={`/stats?${filterToParams(filter).toString()}`}>Stats for these trades →</Link>
        </div>
      </div>

      <FilterBar data={data} filter={filter} onChange={setFilter} />

      <TradesTable
        rows={filtered}
        data={data}
        timeZone={settings.displayTimeZone}
        sort={sort}
        onSort={setSort}
        emptyText="No trades match these filters."
      />
    </div>
  );
}
