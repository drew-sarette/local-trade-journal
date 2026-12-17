/**
 * Statistics per trading day: green and red days, streaks, P&L per week / month / year,
 * and which tags show up on green and on red days. Uses the same URL filter as the
 * trades list and the trade stats.
 */
import { useLiveQuery } from "dexie-react-hooks";
import { useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { db } from "../../db/schema";
import {
  dailyResults,
  daySummary,
  dayStreaks,
  periodEnd,
  periodTotals,
  tagDayStats,
  type DayResult,
  type Period,
} from "../../domain/dayStats";
import {
  applyFilter,
  EMPTY_FILTER,
  filterToParams,
  type TradeFilter,
} from "../../domain/filters";
import { ALL_GROUPS, UNCATEGORIZED_ID } from "../../domain/tagShares";
import type { Unit } from "../../domain/tradeRows";
import { PeriodChart, type PeriodBar } from "../components/charts";
import FilterBar from "../components/FilterBar";
import InfoTip from "../components/InfoTip";
import Breadcrumbs, { lastListUrl } from "../components/Breadcrumbs";
import { tagLabel } from "../components/TagChip";
import { formatAmount, formatDate, pnlClass } from "../format";
import {
  useJournalData,
  useTradeFilter,
  useUnit,
  type JournalData,
} from "../hooks";
import { amount, pct } from "../statFormat";
import type { StatHelp } from "../statsCatalog";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
/** Fewest days a tag needs to be called "most on green/red days". */
const MIN_TAG_DAYS = 3;

const HELP: Record<string, StatHelp> = {
  days: {
    title: "Trading days",
    text: "Days with at least one closed trade. A day is green when its closed trades add up to a profit, red when they add up to a loss, and flat at exactly 0 (in the chosen unit).",
  },
  greenRate: {
    title: "Green days",
    text: "Share of trading days that ended green.",
    formula: "green days ÷ trading days",
  },
  avgDay: {
    title: "Average day",
    text: "What an average trading day made, with the average green day and average red day below it.",
    formula: "net P&L ÷ trading days",
  },
  bestWorst: {
    title: "Best and worst day",
    text: "The trading days with the biggest profit and the biggest loss. Click to open the day.",
  },
  greenStreak: {
    title: "Longest green streak",
    text: "Most green days in a row. Only trading days count: a weekend or a day without trades doesn’t break a streak, a flat day does.",
  },
  redStreak: {
    title: "Longest red streak",
    text: "Most red days in a row. Only trading days count: a weekend or a day without trades doesn’t break a streak, a flat day does.",
  },
  current: {
    title: "Current streak",
    text: "Green or red days in a row up to your latest trading day.",
  },
  overTime: {
    title: "Over time",
    text: "Net P&L, green and red days per week, month or year. Weeks start on Sunday. Click a column or row to see its trades.",
  },
  tags: {
    title: "Tags on green and red days",
    text: "A day has a tag when its day journal or any of its trades has it. “On green days” is the share of all green days with the tag; a tag much more common on red days than on green days is worth a look.",
    formula: "on green days = green days with the tag ÷ all green days",
  },
};

export default function DayStatsPage() {
  const data = useJournalData();
  const [filter, setFilter] = useTradeFilter();
  const [unit] = useUnit();
  const dayTags = useLiveQuery(async () => {
    const days = await db.days.toArray();
    return new Map(
      days.filter((d) => !d.deleted).map((d) => [d.date, d.tagIds]),
    );
  }, []);

  if (!data || !dayTags) return <p className="muted">Loading…</p>;

  // Winners/losers and reviewed filters pick trades, which would make every day green or red: not offered here.
  const dayFilter: TradeFilter = { ...filter, outcome: null, review: null };
  const rows = applyFilter(data.rows, dayFilter, unit);
  const days = dailyResults(rows, unit, dayTags);
  const s = daySummary(days);
  const streak = dayStreaks(days);

  return (
    <div className="stack">
      <Breadcrumbs
        items={[
          { label: "Days", to: lastListUrl("/days") },
          { label: "Day stats" },
        ]}
      />
      <div className="row spread">
        <div className="row title-row">
          <h1>Day stats</h1>
          <span
            className="unit-badge"
            title="Change with the Points | $ switch at the top"
          >
            {unit === "points"
              ? "Points per contract, before fees"
              : "Dollars, net of fees"}
          </span>
        </div>
        <Link to={`/stats?${filterToParams(dayFilter).toString()}`}>
          Trade stats →
        </Link>
      </div>
      <div className="stats-layout">
        <aside className="stats-sidebar">
          <h2>Filters</h2>
          <FilterBar
            data={data}
            filter={dayFilter}
            onChange={setFilter}
            hide={["outcome", "review"]}
          />
        </aside>

        <div className="stack stats-main">
          {days.length === 0 ? (
            <p className="muted">No trading days match these filters.</p>
          ) : (
            <>
              <div className="card stat-strip">
                <Tile
                  help={HELP.days}
                  label="Trading days"
                  value={String(s.days)}
                  sub={`${s.green} green · ${s.red} red${s.flat ? ` · ${s.flat} flat` : ""}`}
                />
                <Tile
                  help={HELP.greenRate}
                  label="Green days"
                  value={pct(s.greenRate)}
                  sub={`${s.green} of ${s.days}`}
                />
                <Tile
                  help={HELP.avgDay}
                  label="Average day"
                  value={amount(s.avgDay, unit)}
                  className={pnlClass(s.avgDay)}
                  sub={`green ${amount(s.avgGreen, unit)} · red ${amount(s.avgRed, unit)}`}
                />
                <Tile
                  help={HELP.bestWorst}
                  label="Best day"
                  value={amount(s.best?.net ?? null, unit)}
                  className={pnlClass(s.best?.net ?? null)}
                  sub={
                    s.best ? (
                      <Link to={`/days/${s.best.date}`}>
                        {formatDate(s.best.date)}
                      </Link>
                    ) : undefined
                  }
                />
                <Tile
                  help={HELP.bestWorst}
                  label="Worst day"
                  value={amount(s.worst?.net ?? null, unit)}
                  className={pnlClass(s.worst?.net ?? null)}
                  sub={
                    s.worst ? (
                      <Link to={`/days/${s.worst.date}`}>
                        {formatDate(s.worst.date)}
                      </Link>
                    ) : undefined
                  }
                />
                <Tile
                  help={HELP.greenStreak}
                  label="Longest green streak"
                  value={`${streak.longestGreen.length} day${streak.longestGreen.length === 1 ? "" : "s"}`}
                  className={streak.longestGreen.length ? "win" : ""}
                  sub={streakDates(
                    streak.longestGreen.from,
                    streak.longestGreen.to,
                  )}
                />
                <Tile
                  help={HELP.redStreak}
                  label="Longest red streak"
                  value={`${streak.longestRed.length} day${streak.longestRed.length === 1 ? "" : "s"}`}
                  className={streak.longestRed.length ? "loss" : ""}
                  sub={streakDates(
                    streak.longestRed.from,
                    streak.longestRed.to,
                  )}
                />
                <Tile
                  help={HELP.current}
                  label="Current streak"
                  value={
                    streak.current === 0
                      ? "—"
                      : `${Math.abs(streak.current)} ${streak.current > 0 ? "green" : "red"}`
                  }
                  className={
                    streak.current > 0
                      ? "win"
                      : streak.current < 0
                        ? "loss"
                        : ""
                  }
                  sub={
                    streak.current === 0 ? "last day was flat" : "days in a row"
                  }
                />
              </div>

              <OverTime days={days} unit={unit} filter={dayFilter} />
              <TagsOnDays data={data} days={days} unit={unit} />
            </>
          )}
          <p className="muted small">
            Only closed trades are counted. Hover or tap ⓘ for what a number
            means.
          </p>
        </div>
      </div>
    </div>
  );
}

function streakDates(from: string | null, to: string | null) {
  if (!from || !to) return undefined;
  return from === to ? (
    <Link to={`/days/${from}`}>{formatDate(from)}</Link>
  ) : (
    <>
      <Link to={`/days/${from}`}>{formatDate(from)}</Link> –{" "}
      <Link to={`/days/${to}`}>{formatDate(to)}</Link>
    </>
  );
}

function Tile({
  help,
  label,
  value,
  sub,
  className = "",
}: {
  help: StatHelp;
  label: string;
  value: string;
  sub?: ReactNode;
  className?: string;
}) {
  return (
    <div>
      <div className="stat-label with-tip">
        {label} <InfoTip help={help} />
      </div>
      <div className={`stat-value ${className}`}>{value}</div>
      {sub && <div className="stat-label">{sub}</div>}
    </div>
  );
}

const PERIODS: { id: Period; label: string }[] = [
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "year", label: "Year" },
];

/** P&L, green and red days per week, month or year. */
function OverTime({
  days,
  unit,
  filter,
}: {
  days: DayResult[];
  unit: Unit;
  filter: TradeFilter;
}) {
  // The period lives in the URL (?period=week) so Back keeps it; month is the default.
  const [params, setParams] = useSearchParams();
  const period: Period =
    params.get("period") === "week"
      ? "week"
      : params.get("period") === "year"
        ? "year"
        : "month";
  const setPeriod = (p: Period) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (p === "month") next.delete("period");
        else next.set("period", p);
        return next;
      },
      { replace: true },
    );
  const navigate = useNavigate();
  const totals = periodTotals(days, period);

  const title = (start: string) => {
    const [y, m] = start.split("-");
    if (period === "year") return y;
    if (period === "month") return `${MONTHS[Number(m) - 1]} ${y}`;
    return `Week of ${formatDate(start)}`;
  };
  const shortLabel = (start: string) => {
    const [y, m, d] = start.split("-");
    if (period === "year") return y;
    if (period === "month")
      return m === "01" || totals.length <= 12
        ? `${MONTHS[Number(m) - 1]}${m === "01" ? ` ${y.slice(2)}` : ""}`
        : MONTHS[Number(m) - 1];
    return `${m}/${d}`;
  };
  // Clicking a period opens its trades (the page's filter, limited to that period).
  const open = (start: string) => {
    const end = periodEnd(start, period);
    const from = filter.from && filter.from > start ? filter.from : start;
    const to = filter.to && filter.to < end ? filter.to : end;
    navigate(
      `/trades?${filterToParams({ ...EMPTY_FILTER, ...filter, from, to }).toString()}`,
    );
  };

  const bars: PeriodBar[] = totals.map((p) => ({
    key: p.start,
    label: shortLabel(p.start),
    net: p.net,
    title: title(p.start),
    lines: [
      `${p.days} day${p.days === 1 ? "" : "s"} · ${p.green} green · ${p.red} red`,
    ],
  }));

  return (
    <section className="day-section over-time">
      <div className="row spread">
        <h2 className="with-tip">
          Over time <InfoTip help={HELP.overTime} />
        </h2>
        <div className="segmented">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={period === p.id ? "selected" : ""}
              onClick={() => setPeriod(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <div className="card">
        <PeriodChart bars={bars} unit={unit} onOpen={open} />
      </div>
      <details className="more">
        <summary>Show as a table</summary>
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>{PERIODS.find((p) => p.id === period)!.label}</th>
                <th className="num">Days</th>
                <th className="num">Green</th>
                <th className="num">Red</th>
                <th className="num">Green days</th>
                <th className="num">Net P&L</th>
                <th className="num">Average day</th>
                <th className="num">Best day</th>
                <th className="num">Worst day</th>
              </tr>
            </thead>
            <tbody>
              {[...totals].reverse().map((p) => (
                <tr
                  key={p.start}
                  className="clickable"
                  onClick={() => open(p.start)}
                >
                  <td>{title(p.start)}</td>
                  <td className="num">{p.days}</td>
                  <td className="num">{p.green}</td>
                  <td className="num">{p.red}</td>
                  <td className="num">{pct(p.green / p.days)}</td>
                  <td className="num">
                    <strong className={pnlClass(p.net)}>
                      {formatAmount(p.net, unit)}
                    </strong>
                  </td>
                  <td className={`num ${pnlClass(p.net)}`}>
                    {formatAmount(
                      Math.round((p.net / p.days) * 100) / 100,
                      unit,
                    )}
                  </td>
                  <td className={`num ${pnlClass(p.best)}`}>
                    {formatAmount(p.best, unit)}
                  </td>
                  <td className={`num ${pnlClass(p.worst)}`}>
                    {formatAmount(p.worst, unit)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

/** Which tags show up on green days and on red days, for all tags or one tag group. */
function TagsOnDays({
  data,
  days,
  unit,
}: {
  data: JournalData;
  days: DayResult[];
  unit: Unit;
}) {
  const [group, setGroup] = useState(ALL_GROUPS);
  const categories = [...data.tagCategories].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const include = (id: string) => {
    const tag = data.tagById.get(id);
    if (!tag) return false; // deleted tag
    return (
      group === ALL_GROUPS || (tag.categoryId ?? UNCATEGORIZED_ID) === group
    );
  };
  const stats = tagDayStats(days, include);
  const green = days.filter((d) => d.net > 0).length;
  const red = days.filter((d) => d.net < 0).length;
  const lean = (t: (typeof stats)[number]) => t.onGreen - t.onRed;
  const enough = stats.filter((t) => t.days >= MIN_TAG_DAYS);
  const greenSide = enough
    .filter((t) => lean(t) > 0)
    .sort((a, b) => lean(b) - lean(a))
    .slice(0, 3);
  const redSide = enough
    .filter((t) => lean(t) < 0)
    .sort((a, b) => lean(a) - lean(b))
    .slice(0, 3);
  const name = (id: string) => {
    const tag = data.tagById.get(id)!;
    return (
      <span className="row tight">
        <span className="swatch" style={{ background: tag.color }} />
        {tagLabel(tag, data.categoryById)}
      </span>
    );
  };

  return (
    <section className="day-section">
      <div className="row spread">
        <h2 className="with-tip">
          Tags on green and red days <InfoTip help={HELP.tags} />
        </h2>
        <select
          value={group}
          onChange={(e) => setGroup(e.target.value)}
          aria-label="Tag group to show"
        >
          <option value={ALL_GROUPS}>All tags</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
          <option value={UNCATEGORIZED_ID}>No group</option>
        </select>
      </div>

      {stats.length === 0 ? (
        <p className="muted small">
          No tags on these days{group === ALL_GROUPS ? "" : " in this group"}.
        </p>
      ) : (
        <>
          <div className="card highlight-cols">
            <LeanList
              title="More common on green days"
              tone="win"
              items={greenSide}
              name={name}
            />
            <LeanList
              title="More common on red days"
              tone="loss"
              items={redSide}
              name={name}
            />
          </div>
          <details className="more">
            <summary>
              All {stats.length} tag{stats.length === 1 ? "" : "s"} as a table
            </summary>
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Tag</th>
                    <th className="num">Days</th>
                    <th className="num">Green</th>
                    <th className="num">Red</th>
                    <th className="num">On green days ({green})</th>
                    <th className="num">On red days ({red})</th>
                    <th className="num">Net P&L of those days</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.map((t) => (
                    <tr
                      key={t.tagId}
                      className={t.days < MIN_TAG_DAYS ? "small-sample" : ""}
                      title={
                        t.days < MIN_TAG_DAYS
                          ? "Few days: read with care"
                          : undefined
                      }
                    >
                      <td>{name(t.tagId)}</td>
                      <td className="num">{t.days}</td>
                      <td className="num">{t.green}</td>
                      <td className="num">{t.red}</td>
                      <td className="num">{pct(t.onGreen)}</td>
                      <td className="num">{pct(t.onRed)}</td>
                      <td className="num">
                        <span className={pnlClass(t.net)}>
                          {formatAmount(t.net, unit)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted small">
              Greyed rows have fewer than {MIN_TAG_DAYS} days.
            </p>
          </details>
        </>
      )}
    </section>
  );
}

function LeanList({
  title,
  tone,
  items,
  name,
}: {
  title: string;
  tone: "win" | "loss";
  items: ReturnType<typeof tagDayStats>;
  name: (id: string) => ReactNode;
}) {
  return (
    <div className="stack-tight">
      <div className={`mini-heading ${tone}`}>
        {tone === "win" ? "▲" : "▼"} {title}
      </div>
      {items.length === 0 ? (
        <span className="muted small">
          None stand out (tags need {MIN_TAG_DAYS}+ days).
        </span>
      ) : (
        <ul className="highlight-list">
          {items.map((t) => (
            <li key={t.tagId} className="lean-item">
              {name(t.tagId)}
              <span className="muted small">
                on {pct(t.onGreen)} of green days · {pct(t.onRed)} of red days
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
