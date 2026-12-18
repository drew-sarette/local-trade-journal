/**
 * The trader score card: the overall score (0–100), a radar ("snowflake") of its six parts,
 * and the same parts as a list with their weight and what each is measured from. Hover a part, on the
 * chart or in the list, to highlight it in both. See domain/score.ts for the scales.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { lossLimitsByDate, MIN_SAMPLE, MIN_SCORE_TRADES, traderScore, type ScorePart, type ScorePartId } from '../../domain/score';
import type { TradeRow, Unit } from '../../domain/tradeRows';
import { useDayIndex } from '../hooks';
import { pct } from '../statFormat';
import InfoTip from './InfoTip';
import { SCORE_HELP } from '../scoreHelp';

const LABELS: Record<ScorePartId, string> = {
  winRate: 'Win rate',
  payoff: 'Payoff',
  process: 'Process',
  sortino: 'Sortino',
  drawdown: 'Drawdown',
  lossLimit: 'Loss limit',
};

/** What each part was measured from, in words. */
function measured(p: ScorePart): string {
  const r = p.raw;
  const notCounted = (what: string) => `not counted: needs ${MIN_SAMPLE} ${what} (${p.count ?? 0} so far)`;
  switch (p.id) {
    case 'winRate':
      return r === null ? '—' : `${pct(r)} of trades won`;
    case 'payoff':
      return r === null ? 'no winning trades' : r === Infinity ? 'no losing trades' : `average win = ${r.toFixed(2)} × average loss`;
    case 'process':
      return p.weight === 0 ? notCounted('reviewed trades with a playbook checklist') : `${pct(r)} of ${p.count} rated trades followed the playbook`;
    case 'sortino':
      if (p.weight === 0) return notCounted('trading days');
      return r === null ? 'no profitable days' : r === Infinity ? 'no losing days' : `Sortino ratio ${r.toFixed(2)} over ${p.count} days`;
    case 'drawdown':
      return r === null ? '—' : r === 0 ? 'no drawdown' : `max drawdown = ${r.toFixed(1)} average losses`;
    case 'lossLimit':
      return p.weight === 0 ? notCounted('days with a loss limit') : `kept the loss limit on ${pct(r)} of ${p.count} days`;
  }
}

export function scoreWord(score: number): string {
  if (score >= 80) return 'Strong';
  if (score >= 60) return 'Solid';
  if (score >= 40) return 'Developing';
  return 'Needs work';
}


interface Props {
  rows: TradeRow[];
  unit: Unit;
  title?: ReactNode;
  /** Shown at the right of the header, e.g. a link. */
  action?: ReactNode;
  /** Text under the score, e.g. "Last 30 days". */
  caption?: ReactNode;
}

export default function ScoreCard({ rows, unit, title = 'Trader score', action, caption }: Props) {
  // Cached: hovering a part only re-renders the highlight, it doesn't re-score.
  const dayByDate = useDayIndex()?.dayByDate;
  const s = useMemo(() => traderScore(rows, unit, lossLimitsByDate(dayByDate?.values() ?? [])), [rows, unit, dayByDate]);
  const [hover, setHover] = useState<ScorePartId | null>(null);

  return (
    <section className="card score-card">
      <div className="row spread">
        <h2 className="with-tip">
          {title} <InfoTip help={SCORE_HELP} />
        </h2>
        {action}
      </div>
      {s.overall === null ? (
        <p className="muted small">
          The score needs at least {MIN_SCORE_TRADES} closed trades ({s.trades} so far{caption ? ' in this period' : ''}).
        </p>
      ) : (
        <div className="score-body">
          <div className="score-chart">
            <Radar parts={s.parts} hover={hover} onHover={setHover} />
          </div>
          <div className="score-side">
            <div>
              <div className="score-overall">
                <strong>{s.overall}</strong>
                <span className="muted"> / 100 · {scoreWord(s.overall)}</span>
              </div>
              <div className="muted small">
                {caption ? <>{caption} · </> : null}
                {s.trades} trades over {s.days} day{s.days === 1 ? '' : 's'}
              </div>
            </div>
            <ul className="score-parts" aria-label="Score parts">
              {s.parts.map((p) => (
                <li key={p.id} className={hover === p.id ? 'hover' : ''} onMouseEnter={() => setHover(p.id)} onMouseLeave={() => setHover(null)}>
                  <span className="score-part-name">
                    {LABELS[p.id]} <span className="muted small">{p.weight ? `${Math.round(p.weight * 100)}%` : 'not counted'}</span>
                  </span>
                  <span className="score-bar" aria-hidden>
                    <span style={{ width: `${p.score}%` }} />
                  </span>
                  <strong className="score-part-value">{p.weight ? p.score : '—'}</strong>
                  <span className="muted small score-part-raw">{measured(p)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}

// ---------- the radar ----------

// Wider than tall: the side labels need room.
const W = 360;
const H = 250;
const CX = W / 2;
const CY = H / 2;
const R = 92; // radius of 100
const RINGS = [20, 40, 60, 80, 100];

/** Point at `value` (0–100) on axis i of n, starting at the top and going clockwise. */
function at(i: number, n: number, value: number): [number, number] {
  const angle = -Math.PI / 2 + (2 * Math.PI * i) / n;
  const r = (R * value) / 100;
  return [CX + r * Math.cos(angle), CY + r * Math.sin(angle)];
}

function Radar({ parts, hover, onHover }: { parts: ScorePart[]; hover: ScorePartId | null; onHover: (id: ScorePartId | null) => void }) {
  const n = parts.length;
  const ring = (v: number) => parts.map((_, i) => at(i, n, v).join(',')).join(' ');
  const shape = parts.map((p, i) => at(i, n, p.score).join(',')).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="radar" role="img" aria-label={parts.map((p) => `${LABELS[p.id]} ${p.score}`).join(', ')}>
      {RINGS.map((v) => (
        <polygon key={v} points={ring(v)} className="chart-grid radar-ring" />
      ))}
      {parts.map((p, i) => {
        const [x, y] = at(i, n, 100);
        return <line key={p.id} x1={CX} y1={CY} x2={x} y2={y} className="chart-grid" />;
      })}
      <polygon points={shape} className="radar-shape" />
      {parts.map((p, i) => {
        const [lx, ly] = at(i, n, 114);
        const [px, py] = at(i, n, p.score);
        const anchor = Math.abs(lx - CX) < 4 ? 'middle' : lx > CX ? 'start' : 'end';
        const active = hover === p.id;
        return (
          <g key={p.id} onMouseEnter={() => onHover(p.id)} onMouseLeave={() => onHover(null)}>
            {/* A bigger invisible target than the dot. */}
            <circle cx={px} cy={py} r={14} className="radar-hit" />
            <circle cx={px} cy={py} r={active ? 6 : 4} className="chart-dot" />
            <text x={lx} y={ly} dy="0.32em" textAnchor={anchor} className={`chart-axis-text${active ? ' radar-label-active' : ''}`}>
              {LABELS[p.id]}
              {active ? ` ${p.score}` : ''}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
