/**
 * The start page: today / this week / this month, today's journal entry (P&L against
 * the day's limits, trades, tags, notes, screenshots, and a reminder of your biggest
 * leaks), what still needs reviewing, the last trading days, accounts (with more than
 * one), and the state of your data.
 */
import { ReconnectButton } from '../components/DriveSync';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { db } from '../../db/schema';
import { accountSummaries, lastDaysStart, monthStart, periodTotal, reviewQueue, unreviewedDays, unreviewedTrades, weekStart, type PeriodTotal } from '../../domain/dashboard';
import { summarizeDays, type DaySummary } from '../../domain/days';
import { expensesIn, totalOf, tradingNet } from '../../domain/expenses';
import { applyFilter, EMPTY_FILTER, filterToParams } from '../../domain/filters';
import { WEEKDAYS } from '../../domain/reports';
import { dateInZone, formatInZone } from '../../domain/time';
import type { TradeRow, Unit } from '../../domain/tradeRows';
import { pnlIn } from '../../domain/tradeRows';
import type { Day, Expense } from '../../domain/types';
import { useSyncStatus } from '../../sync/useSyncStatus';
import DayEntry, { DayTrades, tradesOn } from '../components/DayEntry';
import { findHighlights, type HighlightLine } from '../components/Highlights';
import Scorecard from '../components/Scorecard';
import StatTile from '../components/StatTile';
import { ReviewedMark } from '../components/TradesTable';
import { formatAmount, formatDate, formatMoney, pnlClass } from '../format';
import { useAccountFilter, useDayIndex, useJournalData, useSettings, useUnit, type JournalData } from '../hooks';

/** Days shown in the review list and in the strip of recent days. */
const REVIEW_DAYS_SHOWN = 6;
const TRADES_PER_REVIEW_DAY = 4;
const RECENT_DAYS = 10;
const BACKUP_STALE_DAYS = 7;

const tradesLink = (extra: Partial<typeof EMPTY_FILTER>) => `/trades?${filterToParams({ ...EMPTY_FILTER, ...extra }).toString()}`;
const weekdayOfDate = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

export default function DashboardPage() {
  const data = useJournalData();
  const settings = useSettings();
  const [unit] = useUnit();
  const tz = settings.displayTimeZone;
  const today = dateInZone(new Date().toISOString(), tz);
  const index = useDayIndex();
  // Wrapped in an object: a bare `undefined` would mean "still loading" as well as "never imported".
  const lastImport = useLiveQuery(async () => ({ batch: await db.importBatches.orderBy('importedAt').last() }), []);
  const monthExpenses = useLiveQuery(() => db.expenses.where('date').aboveOrEqual(monthStart(today)).toArray(), [today]);

  // Per-trade totals, cached on the trades: saving today's journal notes refreshes the day
  // records (and re-renders this page) but doesn't change any of these.
  const totals = useMemo(() => {
    if (!data) return null;
    const rows = data.rows;
    return {
      today: periodTotal(rows, unit, today),
      week: periodTotal(rows, unit, weekStart(today)),
      month: periodTotal(rows, unit, monthStart(today)),
      toReviewTrades: unreviewedTrades(rows),
      openTrades: rows.filter((r) => r.trade.status === 'open'),
      // Every account, also those not chosen in the top bar: this card is where you compare them.
      accounts: accountSummaries(data.allRows, unit, today),
    };
  }, [data, unit, today]);

  if (!data || !index || !lastImport || !totals) return <p className="muted">Loading…</p>;

  const rows = data.rows;
  const days = summarizeDays(rows, index.datesWithContent, unit);
  const toReviewDays = unreviewedDays(days, index.reviewed);
  const { toReviewTrades, openTrades, accounts } = totals;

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
        <div className="tiles">
          <PeriodTile label="Today" total={totals.today} unit={unit} link={tradesLink({ from: today })} />
          <PeriodTile label="This week" total={totals.week} unit={unit} link={tradesLink({ from: weekStart(today) })} />
          <PeriodTile label="This month" total={totals.month} unit={unit} link={tradesLink({ from: monthStart(today) })} />
          <AfterExpensesTile rows={rows} expenses={monthExpenses ?? []} from={monthStart(today)} />
          <StatTile
            to={tradesLink({ review: 'unreviewed' })}
            label="To review"
            value={toReviewTrades.length}
            sub={`trade${toReviewTrades.length === 1 ? '' : 's'} · ${toReviewDays.length} day${toReviewDays.length === 1 ? '' : 's'}`}
          />
          {openTrades.length > 0 && <StatTile label="Open trades" value={openTrades.length} sub="not closed in the imported fills" />}
        </div>
      )}

      <TodayJournal today={today} day={index.dayByDate.get(today) ?? null} data={data} unit={unit} tz={tz} />

      {rows.length > 0 && <RecentScore rows={rows} unit={unit} today={today} />}

      {rows.length > 0 && (
        <div className="dashboard-main">
          <ReviewCard rows={rows} reviewed={index.reviewed} days={days} unit={unit} tz={tz} />
          <RecentDays days={days} reviewed={index.reviewed} unit={unit} today={today} />
        </div>
      )}

      {accounts.length > 1 && (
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
                      <AccountButton account={a.account} />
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
      )}

      <DataStatus lastImport={lastImport.batch?.importedAt ?? null} lastBackup={settings.lastBackupAt} tz={tz} />
    </div>
  );
}

/** The trader scorecard over the last SCORE_DAYS calendar days (without the streak table), linking to Trade stats for the same days. */
const SCORE_DAYS = 30;
function RecentScore({ rows, unit, today }: { rows: TradeRow[]; unit: Unit; today: string }) {
  const from = lastDaysStart(today, SCORE_DAYS);
  const recent = useMemo(() => applyFilter(rows, { ...EMPTY_FILTER, from, to: today }, unit), [rows, from, today, unit]);
  return (
    <Scorecard
      rows={recent}
      streaks={false}
      caption={`Last ${SCORE_DAYS} days`}
      action={<Link to={`/stats?${filterToParams({ ...EMPTY_FILTER, from, to: today }).toString()}`}>Trade stats →</Link>}
    />
  );
}

function Card({ title, action, children, className = '' }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card dashboard-card ${className}`}>
      <div className="row spread">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function PeriodTile({ label, total, unit, link }: { label: string; total: PeriodTotal; unit: Unit; link: string }) {
  return (
    <StatTile
      to={link}
      label={label}
      value={total.trades ? formatAmount(total.net, unit) : '—'}
      valueClass={pnlClass(total.net)}
      sub={`${total.trades} trade${total.trades === 1 ? '' : 's'}${total.trades > 0 ? ` · ${Math.round((total.wins / total.trades) * 100)}% won` : ''}`}
    />
  );
}

function Amount({ total, unit }: { total: PeriodTotal; unit: Unit }) {
  return <td className={`num ${pnlClass(total.net)}`}>{total.trades ? formatAmount(total.net, unit) : ''}</td>;
}

/** Leaks to keep in mind before trading, most useful first. */
function watchOut(leaks: HighlightLine[], today: string): HighlightLine[] {
  const todayName = WEEKDAYS[weekdayOfDate(today)];
  const order = ['worst-weekday', 'worst-hour', 'loser-tag', 'worst-playbook', 'worst-tag'];
  return leaks
    .filter((l) => l.key !== 'worst-weekday' || l.name === todayName) // the worst weekday only matters on that day
    .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
    .slice(0, 2);
}

interface TodayProps {
  today: string;
  day: Day | null;
  data: JournalData;
  unit: Unit;
  tz: string;
}

/** Today's journal entry (the same as on today's Day page), a reminder of the biggest leaks, and today's trades. */
function TodayJournal({ today, day, data, unit, tz }: TodayProps) {
  // Cached: typing in today's notes re-renders this, but the highlights only change with the trades.
  const reminders = useMemo(() => {
    const closed = data.rows.filter((r) => r.trade.status === 'closed');
    return closed.length ? watchOut(findHighlights({ data, rows: closed, unit, tz }).leaks, today) : [];
  }, [data, unit, tz, today]);
  const todays = useMemo(() => tradesOn(data.rows, today, unit), [data, today, unit]);
  return (
    <>
      {reminders.length > 0 && (
        <div className="watch-out">
          <span className="watch-out-title">Watch out today</span>
          <ul>
            {reminders.map((l) => (
              <li key={l.key}>
                {l.key === 'worst-weekday' ? 'Your worst weekday' : l.label}: <strong>{l.name}</strong> <span className="muted">· {l.detail}</span>
              </li>
            ))}
          </ul>
          <Link to="/stats" className="small">
            All highlights →
          </Link>
        </div>
      )}
      <DayEntry
        date={today}
        day={day}
        rows={todays}
        title="Today's journal"
        action={
          <Link to={`/days/${today}`} className="small">
            Open day →
          </Link>
        }
      />
      {todays.length > 0 && <DayTrades date={today} rows={todays} data={data} unit={unit} timeZone={tz} title="Today's trades" />}
    </>
  );
}

interface ReviewProps {
  rows: TradeRow[];
  reviewed: Set<string>;
  days: DaySummary[];
  unit: Unit;
  tz: string;
}

/** What still needs reviewing, grouped by day. */
function ReviewCard({ rows, reviewed, days, unit, tz }: ReviewProps) {
  const queue = reviewQueue(rows, reviewed);
  const netOf = new Map(days.map((d) => [d.date, d]));
  return (
    <Card title="To review">
      {queue.length === 0 ? (
        <p className="muted small">All caught up.</p>
      ) : (
        <>
          <p className="muted small">Open a day or trade and tick Reviewed.</p>
          <ul className="review-days">
            {queue.slice(0, REVIEW_DAYS_SHOWN).map((item) => {
              const d = netOf.get(item.date);
              return (
                <li key={item.date}>
                  <div className="review-day">
                    <Link to={`/days/${item.date}`}>{formatDate(item.date)}</Link>
                    <span className="muted small">
                      {[item.dayUnreviewed ? 'day' : null, item.trades.length ? `${item.trades.length} trade${item.trades.length === 1 ? '' : 's'}` : null]
                        .filter(Boolean)
                        .join(' + ')}
                    </span>
                    {d && d.trades > 0 && <span className={`num ${pnlClass(d.net)}`}>{formatAmount(d.net, unit)}</span>}
                  </div>
                  {item.trades.length > 0 && (
                    <ul className="review-trades">
                      {item.trades.slice(0, TRADES_PER_REVIEW_DAY).map((r) => (
                        <li key={r.trade.id}>
                          <Link to={`/trades/${r.trade.id}`}>
                            {formatInZone(r.trade.entryTime, tz, 'HH:mm')} {r.trade.symbol}{' '}
                            <span className={`dir-${r.trade.direction}`}>{r.trade.direction === 'long' ? 'Long' : 'Short'}</span>
                          </Link>
                          <span className={`num ${pnlClass(pnlIn(r, unit))}`}>{r.trade.status === 'open' ? 'open' : formatAmount(pnlIn(r, unit), unit)}</span>
                        </li>
                      ))}
                      {item.trades.length > TRADES_PER_REVIEW_DAY && (
                        <li className="muted small">
                          <Link to={`/days/${item.date}`}>and {item.trades.length - TRADES_PER_REVIEW_DAY} more</Link>
                        </li>
                      )}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
          {queue.length > REVIEW_DAYS_SHOWN && (
            <Link to={tradesLink({ review: 'unreviewed' })} className="small">
              {queue.length - REVIEW_DAYS_SHOWN} more day{queue.length - REVIEW_DAYS_SHOWN === 1 ? '' : 's'}: see unreviewed trades →
            </Link>
          )}
        </>
      )}
    </Card>
  );
}

/** The last trading days as small calendar cells: P&L, trades and the review mark. */
function RecentDays({ days, reviewed, unit, today }: { days: DaySummary[]; reviewed: Set<string>; unit: Unit; today: string }) {
  const recent = days
    .filter((d) => d.trades > 0)
    .slice(0, RECENT_DAYS)
    .reverse(); // oldest on the left, like a calendar
  const biggest = Math.max(1, ...recent.map((d) => Math.abs(d.net)));
  return (
    <Card
      title="Recent trading days"
      action={
        <Link to="/days" className="small">
          Month view →
        </Link>
      }
    >
      <div className="day-strip">
        {recent.map((d) => {
          // Same tint as the month calendar: stronger for bigger days.
          const strength = Math.round(8 + (Math.abs(d.net) / biggest) * 22);
          const tint = d.net !== 0 ? `color-mix(in srgb, var(${d.net > 0 ? '--win' : '--loss'}) ${strength}%, var(--surface))` : undefined;
          return (
            <Link key={d.date} to={`/days/${d.date}`} className={`day-cell ${d.date === today ? 'today' : ''}`} style={{ background: tint }}>
              <span className="calendar-date">
                {WEEKDAYS[weekdayOfDate(d.date)].slice(0, 3)} {d.date.slice(5, 7)}/{d.date.slice(8)}
                {reviewed.has(d.date) && <ReviewedMark />}
              </span>
              <strong className="calendar-pnl">{formatAmount(d.net, unit)}</strong>
              <span className="calendar-sub">
                {d.trades} trade{d.trades === 1 ? '' : 's'}
              </span>
            </Link>
          );
        })}
      </div>
    </Card>
  );
}

/** One quiet line when all is well; a warning card when something needs doing. */
function DataStatus({ lastImport, lastBackup, tz }: { lastImport: string | null; lastBackup: string | null; tz: string }) {
  const sync = useSyncStatus();
  const backupAgeDays = lastBackup ? (Date.now() - Date.parse(lastBackup)) / 86_400_000 : null;
  const backupStale = !sync.connected && (backupAgeDays === null || backupAgeDays > BACKUP_STALE_DAYS);
  const when = (iso: string) => formatInZone(iso, tz, 'MM/dd HH:mm');

  // (No imports yet is already said at the top of the page.)
  const problems: ReactNode[] = [];
  if (sync.connected && sync.error)
    problems.push(
      <>
        Google Drive sync failed. <Link to="/settings/backup-sync">Check Settings</Link>
      </>,
    );
  else if (sync.connected && sync.needsSignIn)
    problems.push(
      <>
        Google Drive needs you to sign in again. <ReconnectButton className="link" />
      </>,
    );
  if (backupStale)
    problems.push(
      <>
        {lastBackup ? `Last backup ${when(lastBackup)}.` : 'No backup yet.'} Your data only lives in this browser:{' '}
        <Link to="/settings/backup-sync">export a backup or connect Google Drive</Link>
      </>,
    );

  if (problems.length) {
    return (
      <section className="card data-warning" role="status">
        <strong>Your data needs attention</strong>
        <ul>
          {problems.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
      </section>
    );
  }
  const drive = sync.connected ? `Google Drive synced${sync.lastSyncAt ? ` ${when(sync.lastSyncAt)}` : ''}` : 'Google Drive not connected';
  return (
    <p className="muted small data-line">
      Last import {lastImport ? when(lastImport) : 'never'} · {drive} · Last backup {lastBackup ? when(lastBackup) : 'never'} ·{' '}
      <Link to="/settings">Settings</Link>
    </p>
  );
}

/**
 * An account's name in the Accounts card: click to show only that account everywhere (the
 * top bar's account switch), again to show all accounts.
 */
function AccountButton({ account }: { account: string }) {
  const [chosen, setChosen] = useAccountFilter();
  const only = chosen.length === 1 && chosen[0] === account;
  const shown = chosen.length === 0 || chosen.includes(account);
  return (
    <button
      type="button"
      className={`link ${shown ? '' : 'muted'}`}
      aria-pressed={only}
      title={only ? 'Showing only this account. Click to show all accounts.' : 'Show only this account, on every page'}
      onClick={() => setChosen(only ? [] : [account])}
    >
      {account || '(no account)'}
      {only && ' ✓'}
    </button>
  );
}

/** This month's trading net P&L minus this month's expenses, in dollars (expenses have no points). */
function AfterExpensesTile({ rows, expenses, from }: { rows: TradeRow[]; expenses: Expense[]; from: string }) {
  const spent = totalOf(expensesIn(expenses, from, null));
  const net = tradingNet(rows, from, null);
  const after = Math.round((net - spent) * 100) / 100;
  return (
    <StatTile
      to={`/expenses?from=${from}`}
      label="Month after expenses"
      value={<span className={pnlClass(after)}>{formatMoney(after)}</span>}
      sub={`${formatMoney(net)} net − ${formatMoney(spent)} expenses`}
    />
  );
}
