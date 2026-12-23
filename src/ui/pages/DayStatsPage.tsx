/**
 * Statistics per trading day: green and red days, streaks, P&L per week / month / year,
 * and which tags show up on green and on red days. Uses the same URL filter as the
 * trades list and the trade stats.
 */
import { useMemo } from 'react';
import { Link } from 'react-router';
import { dailyResults, daySummary, dayStreaks } from '../../domain/dayStats';
import { applyFilter, filterToParams, type TradeFilter } from '../../domain/filters';
import Breadcrumbs from '../components/Breadcrumbs';
import MenuLink from '../components/MenuLink';
import DayOverTime from '../components/DayOverTime';
import DayTagsOnDays from '../components/DayTagsOnDays';
import FilterBar, { type HideableFilter } from '../components/FilterBar';
import StatsLayout from '../components/StatsLayout';
import StatTile from '../components/StatTile';
import { DAY_HELP } from '../dayStatsHelp';
import { formatDate, pnlClass } from '../format';
import { useDayIndex, useJournalData, useTradeFilter, useUnit } from '../hooks';
import { amount, pct } from '../statFormat';

/** Per-trade filters: a day is all its trades, so these are not offered on day stats. */
const DAY_HIDDEN_FILTERS: HideableFilter[] = ['last', 'entryTime', 'direction', 'outcome', 'review', 'process', 'playbook', 'grade', 'level'];

export default function DayStatsPage() {
  const data = useJournalData();
  const [filter, setFilter] = useTradeFilter();
  const [unit] = useUnit();
  const dayTags = useDayIndex()?.tagsByDate;

  // Cached on the data, filter and unit: switching Week / Month / Year doesn't redo them.
  const calc = useMemo(() => {
    if (!data || !dayTags) return null;
    // Per-trade filters would count only part of a day's trades (and winners/losers would make every day green or red).
    // Only day tags pick days (a trade tag would pick part of a day's trades), and trades
    // have their day's tags, so filtering the trades by them picks whole days.
    const dayTagOptions = data.tags.filter((t) => t.kind === 'day');
    const isDayTag = new Set(dayTagOptions.map((t) => t.id));
    const tagIds = filter.tagIds.filter((id) => isDayTag.has(id));
    const dayFilter: TradeFilter = {
      ...filter,
      entryFrom: null,
      entryTo: null,
      last: null,
      direction: null,
      outcome: null,
      review: null,
      process: null,
      playbookIds: [],
      gradeIds: [],
      levelNameIds: [],
      tagIds,
      tagMode: tagIds.length ? filter.tagMode : 'any',
    };
    const days = dailyResults(applyFilter(data.rows, dayFilter, unit), unit, dayTags);
    return { dayFilter, days, dayTagOptions, s: daySummary(days), streak: dayStreaks(days) };
  }, [data, dayTags, filter, unit]);

  if (!data || !calc) return <p className="muted">Loading…</p>;
  const { dayFilter, days, dayTagOptions, s, streak } = calc;

  return (
    <StatsLayout
      title="Day stats"
      unit={unit}
      above={<Breadcrumbs />}
      links={<MenuLink to={`/stats?${filterToParams(dayFilter).toString()}`} sameFilters />}
      sidebar={<FilterBar data={data} filter={dayFilter} onChange={setFilter} hide={DAY_HIDDEN_FILTERS} tagOptions={dayTagOptions} />}
      footnote="Only closed trades are counted. Hover or tap ⓘ for what a number means."
    >
      {days.length === 0 ? (
        <p className="muted">No trading days match these filters.</p>
      ) : (
        <>
          <div className="card stat-strip">
            <StatTile
              bare
              help={DAY_HELP.days}
              label="Trading days"
              value={String(s.days)}
              sub={`${s.green} green · ${s.red} red${s.flat ? ` · ${s.flat} flat` : ''}`}
            />
            <StatTile bare help={DAY_HELP.greenRate} label="Green days" value={pct(s.greenRate)} sub={`${s.green} of ${s.days}`} />
            <StatTile
              bare
              help={DAY_HELP.avgDay}
              label="Average day"
              value={amount(s.avgDay, unit)}
              valueClass={pnlClass(s.avgDay)}
              sub={`green ${amount(s.avgGreen, unit)} · red ${amount(s.avgRed, unit)}`}
            />
            <StatTile
              bare
              help={DAY_HELP.bestWorst}
              label="Best day"
              value={amount(s.best?.net ?? null, unit)}
              valueClass={pnlClass(s.best?.net ?? null)}
              sub={s.best ? <Link to={`/days/${s.best.date}`}>{formatDate(s.best.date)}</Link> : undefined}
            />
            <StatTile
              bare
              help={DAY_HELP.bestWorst}
              label="Worst day"
              value={amount(s.worst?.net ?? null, unit)}
              valueClass={pnlClass(s.worst?.net ?? null)}
              sub={s.worst ? <Link to={`/days/${s.worst.date}`}>{formatDate(s.worst.date)}</Link> : undefined}
            />
            <StatTile
              bare
              help={DAY_HELP.greenStreak}
              label="Longest green streak"
              value={`${streak.longestGreen.length} day${streak.longestGreen.length === 1 ? '' : 's'}`}
              valueClass={streak.longestGreen.length ? 'win' : ''}
              sub={streakDates(streak.longestGreen.from, streak.longestGreen.to)}
            />
            <StatTile
              bare
              help={DAY_HELP.redStreak}
              label="Longest red streak"
              value={`${streak.longestRed.length} day${streak.longestRed.length === 1 ? '' : 's'}`}
              valueClass={streak.longestRed.length ? 'loss' : ''}
              sub={streakDates(streak.longestRed.from, streak.longestRed.to)}
            />
            <StatTile
              bare
              help={DAY_HELP.current}
              label="Current streak"
              value={streak.current === 0 ? '—' : `${Math.abs(streak.current)} ${streak.current > 0 ? 'green' : 'red'}`}
              valueClass={streak.current > 0 ? 'win' : streak.current < 0 ? 'loss' : ''}
              sub={streak.current === 0 ? 'last day was flat' : 'days in a row'}
            />
          </div>

          <DayOverTime days={days} unit={unit} filter={dayFilter} />
          <DayTagsOnDays data={data} days={days} unit={unit} />
        </>
      )}
    </StatsLayout>
  );
}

function streakDates(from: string | null, to: string | null) {
  if (!from || !to) return undefined;
  return from === to ? (
    <Link to={`/days/${from}`}>{formatDate(from)}</Link>
  ) : (
    <>
      <Link to={`/days/${from}`}>{formatDate(from)}</Link> – <Link to={`/days/${to}`}>{formatDate(to)}</Link>
    </>
  );
}
