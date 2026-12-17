/**
 * The start page: today / this week / this month, accounts, what still needs reviewing,
 * recent days, data housekeeping, and FinancialJuice market widgets.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { datesWithDayContent } from '../../db/days';
import { reviewedDates } from '../../db/review';
import { db } from '../../db/schema';
import { accountSummaries, monthStart, periodTotal, unreviewedDays, unreviewedTrades, weekStart, type PeriodTotal } from '../../domain/dashboard';
import { summarizeDays } from '../../domain/days';
import { EMPTY_FILTER, filterToParams } from '../../domain/filters';
import { dateInZone, formatInZone } from '../../domain/time';
import type { Unit } from '../../domain/tradeRows';
import { pnlIn } from '../../domain/tradeRows';
import { useSyncStatus } from '../../sync/useSyncStatus';
import { FinancialJuiceWidget } from '../components/FinancialJuice';
import { formatAmount, formatDate, pnlClass } from '../format';
import { useJournalData, useSettings, useUnit } from '../hooks';

const SHOWN_IN_LIST = 8;
const MARKET_KEY = 'tj.dashboard.market'; // "hidden" when the market widgets are collapsed (per browser)
const BACKUP_STALE_DAYS = 7;

const tradesLink = (extra: Partial<typeof EMPTY_FILTER>) => `/trades?${filterToParams({ ...EMPTY_FILTER, ...extra }).toString()}`;

export default function DashboardPage() {
  const data = useJournalData();
  const settings = useSettings();
  const [unit] = useUnit();
  const tz = settings.displayTimeZone;
  const today = dateInZone(new Date().toISOString(), tz);
  const extra = useLiveQuery(async () => {
    const [reviewed, dates, lastImport] = await Promise.all([reviewedDates(db), datesWithDayContent(db), db.importBatches.orderBy('importedAt').last()]);
    return { reviewed, dates, lastImport };
  }, []);

  if (!data || !extra) return <p className="muted">Loading…</p>;

  const rows = data.rows;
  const days = summarizeDays(rows, extra.dates, unit);
  const toReviewTrades = unreviewedTrades(rows);
  const toReviewDays = unreviewedDays(days, extra.reviewed);
  const openTrades = rows.filter((r) => r.trade.status === 'open');
  const accounts = accountSummaries(rows, unit, today);
  const recentDays = days.filter((d) => d.trades > 0).slice(0, 7);

  return (
    <div className="stack">
      <div className="row spread">
        <h1>Dashboard</h1>
        <span className="muted">{formatDate(today)}</span>
      </div>

      {rows.length === 0 ? (
        <section className="card">
          <p>
            No trades yet. <Link to="/import">Import your Tradovate fills</Link> to get started.
          </p>
        </section>
      ) : (
        <>
          <div className="tiles">
            <PeriodTile label="Today" total={periodTotal(rows, unit, today)} unit={unit} link={tradesLink({ from: today })} />
            <PeriodTile label="This week" total={periodTotal(rows, unit, weekStart(today))} unit={unit} link={tradesLink({ from: weekStart(today) })} />
            <PeriodTile label="This month" total={periodTotal(rows, unit, monthStart(today))} unit={unit} link={tradesLink({ from: monthStart(today) })} />
            <Link to={tradesLink({ review: 'unreviewed' })} className="card tile tile-link">
              <span className="stat-label">To review</span>
              <span className="stat-value">{toReviewTrades.length}</span>
              <span className="stat-label">
                trade{toReviewTrades.length === 1 ? '' : 's'} · {toReviewDays.length} day{toReviewDays.length === 1 ? '' : 's'}
              </span>
            </Link>
            {openTrades.length > 0 && (
              <div className="card tile">
                <span className="stat-label">Open trades</span>
                <span className="stat-value">{openTrades.length}</span>
                <span className="stat-label">not closed in the imported fills</span>
              </div>
            )}
          </div>

          <div className="dashboard-grid">
            <Card title={`Trades to review (${toReviewTrades.length})`}>
              {toReviewTrades.length > 0 && <p className="muted small">Open a trade and tick Reviewed in its journal.</p>}
              {toReviewTrades.length === 0 ? (
                <p className="muted small">All caught up.</p>
              ) : (
                <ul className="review-list">
                  {toReviewTrades.slice(0, SHOWN_IN_LIST).map((r) => (
                    <li key={r.trade.id}>
                      <Link to={`/trades/${r.trade.id}`}>
                        {formatInZone(r.trade.entryTime, tz, 'MM/dd HH:mm')} {r.trade.symbol}{' '}
                        <span className={`dir-${r.trade.direction}`}>{r.trade.direction === 'long' ? 'Long' : 'Short'}</span>
                      </Link>
                      <span className={`num ${pnlClass(pnlIn(r, unit))}`}>{r.trade.status === 'open' ? 'open' : formatAmount(pnlIn(r, unit), unit)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {toReviewTrades.length > SHOWN_IN_LIST && (
                <Link to={tradesLink({ review: 'unreviewed' })} className="small">
                  All {toReviewTrades.length} →
                </Link>
              )}
            </Card>

            <Card title={`Days to review (${toReviewDays.length})`}>
              {toReviewDays.length > 0 && <p className="muted small">Open a day and tick Reviewed in its day journal.</p>}
              {toReviewDays.length === 0 ? (
                <p className="muted small">All caught up.</p>
              ) : (
                <ul className="review-list">
                  {toReviewDays.slice(0, SHOWN_IN_LIST).map((d) => (
                    <li key={d.date}>
                      <Link to={`/days/${d.date}`}>{formatDate(d.date)}</Link>
                      <span className={`num ${pnlClass(d.net)}`}>{formatAmount(d.net, unit)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {toReviewDays.length > SHOWN_IN_LIST && <span className="muted small">and {toReviewDays.length - SHOWN_IN_LIST} more</span>}
            </Card>

            <Card title="Accounts">
              <div className="table-scroll">
                <table className="table compact">
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th className="num">Today</th>
                      <th className="num">Week</th>
                      <th className="num">Month</th>
                      <th className="num">All time</th>
                      <th className="num">Trades</th>
                      <th>Last traded</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accounts.map((a) => (
                      <tr key={a.account}>
                        <td>
                          <Link to={tradesLink({ accounts: [a.account] })}>{a.account || '(no account)'}</Link>
                          {a.openTrades > 0 && <span className="badge">{a.openTrades} open</span>}
                        </td>
                        <Amount total={a.today} unit={unit} />
                        <Amount total={a.week} unit={unit} />
                        <Amount total={a.month} unit={unit} />
                        <Amount total={a.all} unit={unit} />
                        <td className="num">{a.all.trades}</td>
                        <td>{a.lastTradeDate ? formatDate(a.lastTradeDate) : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card title="Recent days">
              <table className="table compact">
                <tbody>
                  {recentDays.map((d) => (
                    <tr key={d.date}>
                      <td>
                        <Link to={`/days/${d.date}`}>{formatDate(d.date)}</Link>
                      </td>
                      <td className="num muted">
                        {d.trades} trade{d.trades === 1 ? '' : 's'}
                      </td>
                      <td className="num">
                        <strong className={pnlClass(d.net)}>{formatAmount(d.net, unit)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Link to="/days?view=month" className="small">
                Month view →
              </Link>
            </Card>

            <Housekeeping lastImport={extra.lastImport?.importedAt ?? null} lastBackup={settings.lastBackupAt} tz={tz} />
          </div>
        </>
      )}

      <MarketWidgets />
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card dashboard-card">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function PeriodTile({ label, total, unit, link }: { label: string; total: PeriodTotal; unit: Unit; link: string }) {
  return (
    <Link to={link} className="card tile tile-link">
      <span className="stat-label">{label}</span>
      <span className={`stat-value ${pnlClass(total.net)}`}>{total.trades ? formatAmount(total.net, unit) : '—'}</span>
      <span className="stat-label">
        {total.trades} trade{total.trades === 1 ? '' : 's'}
        {total.trades > 0 && ` · ${Math.round((total.wins / total.trades) * 100)}% won`}
      </span>
    </Link>
  );
}

function Amount({ total, unit }: { total: PeriodTotal; unit: Unit }) {
  return <td className={`num ${pnlClass(total.net)}`}>{total.trades ? formatAmount(total.net, unit) : ''}</td>;
}

function Housekeeping({ lastImport, lastBackup, tz }: { lastImport: string | null; lastBackup: string | null; tz: string }) {
  const sync = useSyncStatus();
  const backupAgeDays = lastBackup ? (Date.now() - Date.parse(lastBackup)) / 86_400_000 : null;
  const backupStale = !sync.connected && (backupAgeDays === null || backupAgeDays > BACKUP_STALE_DAYS);
  const when = (iso: string) => formatInZone(iso, tz, 'MM/dd/yyyy HH:mm');
  return (
    <Card title="Your data">
      <dl className="facts">
        <dt>Last import</dt>
        <dd>
          {lastImport ? when(lastImport) : 'never'} · <Link to="/import">Import</Link>
        </dd>
        <dt>Google Drive</dt>
        <dd>
          {!sync.connected ? (
            <span className="muted">not connected</span>
          ) : sync.error ? (
            <span className="loss">sync error</span>
          ) : sync.needsSignIn ? (
            <span className="loss">needs reconnect</span>
          ) : (
            <span>synced{sync.lastSyncAt ? ` ${formatInZone(sync.lastSyncAt, tz, 'MM/dd HH:mm')}` : ''}</span>
          )}{' '}
          · <Link to="/settings">Settings</Link>
        </dd>
        <dt>Last backup</dt>
        <dd>
          <span className={backupStale ? 'loss' : ''}>{lastBackup ? when(lastBackup) : 'never'}</span>
          {backupStale && <span className="muted"> · your data only lives in this browser; export a backup in Settings</span>}
        </dd>
      </dl>
    </Card>
  );
}

function MarketWidgets() {
  const [hidden, setHidden] = useState(() => localStorage.getItem(MARKET_KEY) === 'hidden');
  const toggle = () => {
    localStorage.setItem(MARKET_KEY, hidden ? 'shown' : 'hidden');
    setHidden(!hidden);
  };
  return (
    <section className="stack-tight">
      <div className="row spread">
        <h2>Market</h2>
        <button type="button" className="link" onClick={toggle}>
          {hidden ? 'Show' : 'Hide'}
        </button>
      </div>
      {!hidden && (
        <>
          <p className="muted small">
            Free widgets from{' '}
            <a href="https://www.financialjuice.com" target="_blank" rel="noreferrer">
              FinancialJuice
            </a>{' '}
            (delayed 15+ seconds; times in your computer's timezone). Turn on TickStrike's sound with its speaker button.
          </p>
          <div className="market-grid">
            <div className="card market-ts">
              <h3>TickStrike</h3>
              <FinancialJuiceWidget type="TS" title="FinancialJuice TickStrike" width={300} height={90} />
            </div>
            <div className="card market-cal">
              <h3>Economic calendar</h3>
              <FinancialJuiceWidget type="ECOCAL" title="FinancialJuice economic calendar" height={560} />
            </div>
            <div className="card market-news">
              <h3>Headlines</h3>
              <FinancialJuiceWidget type="NEWS" title="FinancialJuice headlines" height={560} />
            </div>
          </div>
        </>
      )}
    </section>
  );
}
