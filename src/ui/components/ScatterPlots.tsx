/**
 * Scatter plot cards on the Stats page: the filtered trades as dots, with a choice of what goes
 * across and what goes up, and optionally a line of best fit with ±1 / ±2 SD bands. The user
 * can add as many as they like, like tag breakdowns; the list is the `scatterPlots` setting.
 */
import { useMemo } from 'react';
import { setSetting, type ScatterPlotConfig } from '../../db/settings';
import { db } from '../../db/schema';
import { correlationWords, linearFit, SCATTER_AXES, SCATTER_AXIS_BY_ID, scatterPoints, type ScatterAxisId, type ScatterAxisKind, type ScatterFit } from '../../domain/scatter';
import type { TradeRow, Unit } from '../../domain/tradeRows';
import { scatterDelta, slopeStep } from '../scatterFormat';
import { ScatterChart } from './charts';
import InfoTip from './InfoTip';

interface Props {
  /** The trades matching the page's filter. */
  rows: TradeRow[];
  unit: Unit;
  timeZone: string;
  configs: ScatterPlotConfig[];
}

const FITS: { value: ScatterFit; label: string }[] = [
  { value: 'none', label: 'No line' },
  { value: 'line', label: 'Line of best fit' },
  { value: 'sd1', label: 'Line ± 1 SD' },
  { value: 'sd2', label: 'Line ± 1 and 2 SD' },
];

/** All the scatter plot cards, then the button that adds one. */
export default function ScatterPlots({ rows, unit, timeZone, configs }: Props) {
  const save = (next: ScatterPlotConfig[]) => void setSetting(db, 'scatterPlots', next);
  const update = (id: string, patch: Partial<ScatterPlotConfig>) => save(configs.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  return (
    <>
      {configs.map((config) => (
        <ScatterCard
          key={config.id}
          config={config}
          rows={rows}
          unit={unit}
          timeZone={timeZone}
          onChange={(patch) => update(config.id, patch)}
          onRemove={() => save(configs.filter((c) => c.id !== config.id))}
        />
      ))}
      <button type="button" className="add-breakdown" onClick={() => save([...configs, { id: crypto.randomUUID(), x: 'r', y: 'pnl', fit: 'sd1' }])}>
        + Add scatter plot
      </button>
    </>
  );
}

interface CardProps {
  config: ScatterPlotConfig;
  rows: TradeRow[];
  unit: Unit;
  timeZone: string;
  onChange: (patch: Partial<ScatterPlotConfig>) => void;
  onRemove: () => void;
}

function ScatterCard({ config, rows, unit, timeZone, onChange, onRemove }: CardProps) {
  // An axis that no longer exists (from an older version) falls back to P&L.
  const x = SCATTER_AXIS_BY_ID.get(config.x) ?? SCATTER_AXES[0];
  const y = SCATTER_AXIS_BY_ID.get(config.y) ?? SCATTER_AXES[0];
  const { points, skipped } = useMemo(() => scatterPoints(rows, x, y, unit, timeZone), [rows, x, y, unit, timeZone]);
  const fit = useMemo(() => (config.fit === 'none' ? null : linearFit(points)), [points, config.fit]);
  const missing = [x.missing, y.missing].filter((m, i, all): m is string => !!m && all.indexOf(m) === i).join(' or ');

  const axisSelect = (value: ScatterAxisId, label: string, onPick: (id: ScatterAxisId) => void) => (
    <label className="row">
      <span className="muted small">{label}</span>
      <select value={value} onChange={(e) => onPick(e.target.value as ScatterAxisId)}>
        {SCATTER_AXES.map((a) => (
          <option key={a.id} value={a.id}>
            {a.label}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <section className="card stack-tight scatter-card">
      <div className="row spread">
        <h2 className="with-tip">
          {y.label} vs {x.label} <InfoTip help="scatter" />
        </h2>
        <button type="button" className="icon-button" onClick={onRemove} title="Remove this scatter plot" aria-label="Remove this scatter plot">
          ×
        </button>
      </div>
      <div className="row wrap scatter-controls">
        {axisSelect(x.id, 'Across', (id) => onChange({ x: id }))}
        <button type="button" className="link" title="Swap the axes" aria-label="Swap the axes" onClick={() => onChange({ x: y.id, y: x.id })}>
          ⇄
        </button>
        {axisSelect(y.id, 'Up', (id) => onChange({ y: id }))}
        <select value={config.fit} aria-label="Line of best fit" onChange={(e) => onChange({ fit: e.target.value as ScatterFit })}>
          {FITS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
      </div>

      {points.length === 0 ? (
        <p className="muted small">No closed trades here have both values{missing ? ` (trades with ${missing} aren't plotted)` : ''}.</p>
      ) : (
        <>
          <ScatterChart points={points} x={x} y={y} unit={unit} timeZone={timeZone} fit={fit} showFit={config.fit !== 'none'} bands={config.fit === 'sd2' ? 2 : config.fit === 'sd1' ? 1 : 0} />
          {config.fit !== 'none' && <FitSummary fit={fit} xLabel={x.label} yLabel={y.label} xKind={x.kind} yKind={y.kind} bands={config.fit} unit={unit} />}
          <p className="muted small">
            {points.length} trade{points.length === 1 ? '' : 's'}.
            {skipped > 0 && ` ${skipped} closed trade${skipped === 1 ? ' has' : 's have'} ${missing || 'a missing value'} and ${skipped === 1 ? "isn't" : "aren't"} plotted.`}
          </p>
        </>
      )}
    </section>
  );
}

interface FitSummaryProps {
  fit: ReturnType<typeof linearFit>;
  xLabel: string;
  yLabel: string;
  xKind: ScatterAxisKind;
  yKind: ScatterAxisKind;
  bands: ScatterFit;
  unit: Unit;
}

/** The line of best fit in words: slope, correlation, and what the bands mean. */
function FitSummary({ fit, xLabel, yLabel, xKind, yKind, bands, unit }: FitSummaryProps) {
  if (!fit) return <p className="muted small">A line of best fit needs at least 3 trades with different {xLabel} values.</p>;
  const { step, words } = slopeStep(xKind, unit, xLabel);
  const spread = (k: number) => scatterDelta(yKind, k * fit.sd, unit).replace(/^\+/, '');
  return (
    <div className="scatter-legend small">
      <div className="row wrap">
        <span className="row">
          <span className="scatter-key-line" aria-hidden /> Line of best fit
        </span>
        {bands !== 'line' && (
          <span className="row">
            <span className="scatter-key-band" aria-hidden /> ±1 SD: ±{spread(1)}
          </span>
        )}
        {bands === 'sd2' && (
          <span className="row">
            <span className="scatter-key-band-2" aria-hidden /> ±2 SD: ±{spread(2)}
          </span>
        )}
      </div>
      <p className="muted">
        On average, {yLabel} changes by {scatterDelta(yKind, fit.slope * step, unit)} for {words}. Correlation r ={' '}
        {fit.r.toFixed(2)}: {correlationWords(fit.r)} (R² {(fit.r * fit.r).toFixed(2)}, so the line explains about {Math.round(fit.r * fit.r * 100)}% of the spread
        in {yLabel}).
        {bands !== 'line' && ` About two thirds of trades fall within 1 SD of the line${bands === 'sd2' ? ', and about 95% within 2 SD,' : ''} if the spread is roughly even.`}{' '}
        A relationship shows two things go together, not that one causes the other.
      </p>
    </div>
  );
}
