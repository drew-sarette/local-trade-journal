/**
 * Trade stats → Process: did you follow your playbook? (rules in domain/process.ts)
 * - the 2×2 grid of good/bad wins and losses, with the process rate and what following pays;
 * - which checklist items you skip most, and what skipping them cost;
 * - the same per playbook, to tell a playbook problem from a discipline problem;
 * - the process rate per week.
 */
import { Link } from 'react-router';
import { periodEnd } from '../../domain/dayStats';
import type { TradeFilter } from '../../domain/filters';
import {
  NO_PLAYBOOK_KEY,
  processByPlaybook,
  processByWeek,
  processSummary,
  QUADRANTS,
  skippedItems,
  type ProcessSummary,
} from '../../domain/process';
import type { Stats } from '../../domain/stats';
import type { TradeRow, Unit } from '../../domain/tradeRows';
import { formatAmount, formatDate, pnlClass } from '../format';
import type { JournalData } from '../hooks';
import { amount, pct } from '../statFormat';
import { RateChart, type RateBar } from './charts';
import InfoTip from './InfoTip';
import StatTile from './StatTile';

/** Fewer rated trades than this and a playbook gets no verdict. */
const MIN_FOR_VERDICT = 5;
/** Below this process rate a playbook is "often not followed". */
const DISCIPLINE_LINE = 0.7;

interface Props {
  data: JournalData;
  rows: TradeRow[];
  unit: Unit;
  shown: (id: string) => boolean;
  /** Open the trades list with this added to the filter. */
  drill: (extra: Partial<TradeFilter>) => void;
}

export default function ProcessStats({ data, rows, unit, shown, drill }: Props) {
  const summary = processSummary(rows, unit);
  const anyShown = ['processGrid', 'processSkipped', 'processByPlaybook', 'processOverTime'].some(shown);
  if (!anyShown) return null;

  return (
    <section className="stack">
      <h2 className="section-title with-tip">
        Did you follow your playbook? <InfoTip help="processGrid" />
      </h2>
      {summary.rated === 0 ? (
        <p className="card muted small">
          No rated trades here yet. A trade is rated once you tick <strong>Reviewed</strong> on it: it followed its playbook when it has one and its
          whole checklist is ticked. Give your playbooks checklists in <Link to="/settings/playbooks">Settings → Playbooks</Link>.
          {summary.unrated > 0 && (
            <>
              {' '}
              <button type="button" className="link" onClick={() => drill({ process: 'unrated' })}>
                See the {summary.unrated} trade{summary.unrated === 1 ? '' : 's'} not rated yet
              </button>
              .
            </>
          )}
        </p>
      ) : (
        <>
          {shown('processGrid') && <ProcessGrid summary={summary} unit={unit} drill={drill} />}
          {shown('processSkipped') && <SkippedItems data={data} rows={rows} unit={unit} />}
          {shown('processByPlaybook') && <ByPlaybook data={data} rows={rows} unit={unit} drill={drill} />}
          {shown('processOverTime') && <OverTime rows={rows} drill={drill} />}
        </>
      )}
    </section>
  );
}

// ---------- the grid ----------

function ProcessGrid({ summary, unit, drill }: { summary: ProcessSummary; unit: Unit; drill: Props['drill'] }) {
  const { followed, broken, cells, rated, unrated, rate } = summary;
  const edge = followed.expectancy !== null && broken.expectancy !== null ? followed.expectancy - broken.expectancy : null;
  const breakeven = followed.breakeven + broken.breakeven;

  return (
    <div className="stack-tight">
      <div className="tiles">
        <StatTile
          label="Process rate"
          value={pct(rate)}
          valueClass={rate !== null && rate >= DISCIPLINE_LINE ? 'win' : 'loss'}
          sub={`${followed.trades} of ${rated} rated trade${rated === 1 ? '' : 's'} followed the playbook`}
        />
        <StatTile label="Followed: expectancy" value={amount(followed.expectancy, unit)} valueClass={pnlClass(followed.expectancy)} sub={`per trade · ${followed.trades} trades`} />
        <StatTile label="Not followed: expectancy" value={amount(broken.expectancy, unit)} valueClass={pnlClass(broken.expectancy)} sub={`per trade · ${broken.trades} trades`} />
        <StatTile
          label="What following pays"
          value={edge === null ? '—' : formatAmount(edge, unit)}
          valueClass={pnlClass(edge)}
          sub={edge === null ? 'needs trades on both sides' : edge > 0 ? 'more per trade when you follow it' : 'following it isn’t paying: check the playbooks'}
        />
      </div>

      <div className="card process-grid" role="table" aria-label="Good and bad wins and losses">
        <div role="row" className="process-grid-row">
          <span role="columnheader" />
          <span role="columnheader" className="stat-label">
            Win
          </span>
          <span role="columnheader" className="stat-label">
            Loss
          </span>
        </div>
        {(['followed', 'broken'] as const).map((process) => (
          <div role="row" key={process} className="process-grid-row">
            <span role="rowheader" className="stat-label">
              {process === 'followed' ? 'Followed playbook' : 'Didn’t follow'}
            </span>
            {QUADRANTS.filter((q) => q.process === process).map((q) => (
              <Cell key={q.id} label={q.label} stats={cells[q.id]} rated={rated} unit={unit} tone={q.id} onOpen={() => drill({ process: q.process, outcome: q.outcome })} />
            ))}
          </div>
        ))}
      </div>
      <p className="muted small">
        {breakeven > 0 && `${breakeven} breakeven trade${breakeven === 1 ? ' is' : 's are'} in neither column. `}
        {unrated > 0 && (
          <>
            {unrated} closed trade{unrated === 1 ? ' isn’t' : 's aren’t'} rated yet (not reviewed, or a playbook without a checklist):{' '}
            <button type="button" className="link small" onClick={() => drill({ process: 'unrated' })}>
              review them
            </button>
            .
          </>
        )}
      </p>
    </div>
  );
}

const CELL_HINT: Record<string, string> = {
  goodWin: 'Keep doing this',
  goodLoss: 'Cost of doing business',
  badWin: 'Luck rewarding a habit',
  badLoss: 'Avoidable',
};

function Cell({ label, stats, rated, unit, tone, onOpen }: { label: string; stats: Stats; rated: number; unit: Unit; tone: string; onOpen: () => void }) {
  return (
    <button type="button" role="cell" className={`process-cell ${tone}`} onClick={onOpen} disabled={stats.trades === 0} title={`Open the ${label.toLowerCase()}`}>
      <span className="process-cell-head">
        <strong>{label}</strong>
        <span className="muted small">{CELL_HINT[tone]}</span>
      </span>
      <span className="process-cell-count">
        {stats.trades} <span className="muted small">trade{stats.trades === 1 ? '' : 's'} · {pct(rated ? stats.trades / rated : null)}</span>
      </span>
      <span className="small">
        <strong className={pnlClass(stats.net)}>{formatAmount(stats.net, unit)}</strong>
        <span className="muted"> · avg {amount(stats.expectancy, unit)}</span>
      </span>
    </button>
  );
}

// ---------- skipped items ----------

function SkippedItems({ data, rows, unit }: { data: JournalData; rows: TradeRow[]; unit: Unit }) {
  const items = skippedItems(rows, unit, data.playbookById);
  return (
    <section className="stack-tight">
      <h3 className="with-tip">
        What you skip, and what it costs <InfoTip help="processSkipped" />
      </h3>
      {items.length === 0 ? (
        <p className="muted small">Nothing skipped on rated trades.</p>
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>Checklist item</th>
                <th className="num">Skipped</th>
                <th className="num">P&L when skipped</th>
                <th className="num">Avg per trade</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id}>
                  <td className={i.id === NO_PLAYBOOK_KEY ? 'muted' : ''}>{i.label}</td>
                  <td className="num">
                    {i.stats.trades} <span className="muted">of {i.applicable} · {pct(i.applicable ? i.stats.trades / i.applicable : null)}</span>
                  </td>
                  <td className="num">
                    <strong className={pnlClass(i.stats.net)}>{formatAmount(i.stats.net, unit)}</strong>
                  </td>
                  <td className="num">
                    <span className={pnlClass(i.stats.expectancy)}>{amount(i.stats.expectancy, unit)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ---------- per playbook ----------

function verdict(s: ProcessSummary): { text: string; className: string } {
  if (s.rated < MIN_FOR_VERDICT) return { text: `needs ${MIN_FOR_VERDICT}+ rated trades`, className: 'muted' };
  if (s.followed.trades >= MIN_FOR_VERDICT && (s.followed.expectancy ?? 0) <= 0) return { text: 'Loses even when followed: review the playbook', className: 'loss' };
  if ((s.rate ?? 0) < DISCIPLINE_LINE) return { text: 'Often not followed: work on discipline', className: 'loss' };
  return { text: 'On track', className: 'win' };
}

function ByPlaybook({ data, rows, unit, drill }: { data: JournalData; rows: TradeRow[]; unit: Unit; drill: Props['drill'] }) {
  const playbooks = processByPlaybook(rows, unit);
  return (
    <section className="stack-tight">
      <h3 className="with-tip">
        By playbook <InfoTip help="processByPlaybook" />
      </h3>
      {playbooks.length === 0 ? (
        <p className="muted small">No rated trades with a playbook.</p>
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>Playbook</th>
                <th className="num">Rated</th>
                <th className="num">Followed</th>
                <th className="num">Avg followed</th>
                <th className="num">Avg not followed</th>
                <th className="num">Good losses</th>
                <th>Verdict</th>
              </tr>
            </thead>
            <tbody>
              {playbooks.map(({ playbookId, summary: s }) => {
                const v = verdict(s);
                return (
                  <tr key={playbookId} className="clickable" onClick={() => drill({ playbookIds: [playbookId] })}>
                    <td>{data.playbookById.get(playbookId)?.name ?? '?'}</td>
                    <td className="num">{s.rated}</td>
                    <td className="num">{pct(s.rate)}</td>
                    <td className="num">
                      <span className={pnlClass(s.followed.expectancy)}>{amount(s.followed.expectancy, unit)}</span>
                    </td>
                    <td className="num">
                      <span className={pnlClass(s.broken.expectancy)}>{amount(s.broken.expectancy, unit)}</span>
                    </td>
                    <td className="num">{s.cells.goodLoss.trades}</td>
                    <td className={`small ${v.className}`}>{v.text}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ---------- over time ----------

function OverTime({ rows, drill }: { rows: TradeRow[]; drill: Props['drill'] }) {
  const weeks = processByWeek(rows);
  const bars: RateBar[] = weeks.map((w) => ({
    key: w.start,
    label: `${w.start.slice(5, 7)}/${w.start.slice(8)}`,
    rate: w.rate,
    title: `Week of ${formatDate(w.start)}`,
    lines: [`${w.followed} of ${w.rated} rated trade${w.rated === 1 ? '' : 's'} followed`],
  }));
  return (
    <section className="stack-tight">
      <h3 className="with-tip">
        Process rate per week <InfoTip help="processOverTime" />
      </h3>
      <p className="muted small">The dashed line is {Math.round(DISCIPLINE_LINE * 100)}%: below it, the playbook is more often a suggestion than a rule.</p>
      <div className="card">
        <RateChart bars={bars} target={DISCIPLINE_LINE} onOpen={(start) => drill({ from: start, to: periodEnd(start, 'week') })} />
      </div>
    </section>
  );
}
