/**
 * Small hand-made SVG charts for the Stats page (no chart library).
 * Colors come from the app's CSS variables, so light and dark mode both work.
 * Green/red is never the only signal: bars go up or down from zero and every number is signed.
 */
import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import type { EquityPoint, Excursion } from '../../domain/performance';
import type { HistogramBucket } from '../../domain/reports';
import type { Stats } from '../../domain/stats';
import { formatInZone } from '../../domain/time';
import type { Unit } from '../../domain/tradeRows';
import { formatAmount } from '../format';
import type { LinearFit, ScatterAxis, ScatterPoint } from '../../domain/scatter';
import { scatterTick, scatterTicks, scatterValue } from '../scatterFormat';

// ---------- shared pieces ----------

/** Width of an element, kept up to date as the window resizes. */
export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    setWidth(el.clientWidth);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** About `count` round tick values covering [min, max] (always includes 0 when in range). */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const rough = (max - min) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? 10 * power;
  const ticks: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 1e-9; v += step) ticks.push(Math.round(v / step) * step);
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

/** Axis label: compact for big numbers ("12K"), no decimals. `null` unit = a plain count. */
function tickLabel(v: number, unit: Unit | null): string {
  const abs = Math.abs(v);
  const text = abs >= 10_000 ? `${Math.round(v / 1000)}K` : abs >= 1000 ? `${(v / 1000).toFixed(1).replace(/\.0$/, '')}K` : String(Math.round(v * 100) / 100);
  return unit === 'dollars' ? (v < 0 ? `-$${text.slice(1)}` : `$${text}`) : text;
}

function Tooltip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  // Keep it inside the chart: flip to the left of the pointer near the right edge.
  const left = x > width - 200 ? undefined : x + 12;
  const right = x > width - 200 ? width - x + 12 : undefined;
  return (
    <div className="chart-tooltip" style={{ left, right, top: Math.max(0, y - 10) }}>
      {children}
    </div>
  );
}

const PAD = { top: 12, right: 16, bottom: 28, left: 64 };

/** Y gridlines with labels, plus a stronger line at zero. */
function YAxis({ ticks, y, width, unit }: { ticks: number[]; y: (v: number) => number; width: number; unit: Unit | null }) {
  return (
    <g className="chart-axis">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className={t === 0 ? 'chart-zero' : 'chart-grid'} />
          <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end">
            {tickLabel(t, unit)}
          </text>
        </g>
      ))}
    </g>
  );
}

// ---------- equity curve ----------

interface EquityProps {
  curve: EquityPoint[];
  drawdown: Excursion | null;
  unit: Unit;
  timeZone: string;
  height?: number;
}

/** Cumulative P&L per closed trade, with the max drawdown shaded. Click a point to open the trade. */
export function EquityChart({ curve, drawdown, unit, timeZone, height = 280 }: EquityProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const navigate = useNavigate();

  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  // The axes, the line and the date labels only change with the data or the size, not on
  // every mouse move (the hover just moves the crosshair), so they are cached.
  const { ticks, path, labels } = useMemo(() => {
    let lo = 0;
    let hi = 0;
    for (const p of curve) {
      lo = Math.min(lo, p.equity);
      hi = Math.max(hi, p.equity);
    }
    const ticks = niceTicks(lo, hi);
    const x = (i: number) => PAD.left + (curve.length ? ((i + 1) / curve.length) * plotW : 0);
    const y = (v: number) => PAD.top + ((ticks[ticks.length - 1] - v) / (ticks[ticks.length - 1] - ticks[0])) * plotH;
    const path = [0, ...curve.map((p) => p.equity)].map((v, k) => `${k ? 'L' : 'M'}${x(k - 1).toFixed(1)},${y(v).toFixed(1)}`).join('');
    // A few dates along the bottom, each date once.
    const dateOf = (i: number) => formatInZone(curve[i].row.trade.exitTime!, timeZone, 'MM/dd/yy');
    const labelCount = Math.max(2, Math.min(6, Math.floor(plotW / 110)));
    const labels: { i: number; text: string }[] = [];
    for (let k = 0; k < labelCount && curve.length; k++) {
      const i = Math.round((k / (labelCount - 1)) * (curve.length - 1));
      const text = dateOf(i);
      if (!labels.length || text !== labels[labels.length - 1].text) labels.push({ i, text });
    }
    return { ticks, path, labels };
  }, [curve, plotW, plotH, timeZone]);
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  // Index -1 is the start (0 before the first trade).
  const x = (i: number) => PAD.left + (curve.length ? ((i + 1) / curve.length) * plotW : 0);
  const y = (v: number) => PAD.top + ((yMax - v) / (yMax - yMin)) * plotH;

  function onMove(e: React.PointerEvent<SVGRectElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - box.left) / box.width) * curve.length) - 1;
    setHover(Math.min(curve.length - 1, Math.max(0, i)));
  }

  const p = hover !== null ? curve[hover] : null;
  const last = curve[curve.length - 1];
  const showDd = drawdown && drawdown.amount > 0;

  return (
    <div ref={ref} className="chart">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={`Equity curve over ${curve.length} trades, ending at ${formatAmount(last?.equity, unit)}`}>
          {showDd && (
            <g>
              <rect
                x={x(drawdown.fromIndex)}
                width={Math.max(2, x(drawdown.toIndex) - x(drawdown.fromIndex))}
                y={PAD.top}
                height={plotH}
                className="chart-drawdown"
              />
              {x(drawdown.toIndex) - x(drawdown.fromIndex) > 90 && (
                <text x={x(drawdown.fromIndex) + 6} y={PAD.top + plotH - 6} className="chart-note">
                  Max drawdown
                </text>
              )}
            </g>
          )}
          <YAxis ticks={ticks} y={y} width={width} unit={unit} />
          <g className="chart-axis">
            {labels.map(({ i, text }) => (
              <text key={i} x={x(i)} y={height - 8} textAnchor={i === 0 ? 'start' : i === curve.length - 1 ? 'end' : 'middle'}>
                {text}
              </text>
            ))}
          </g>
          <path d={path} className="chart-line" />
          {last && <circle cx={x(curve.length - 1)} cy={y(last.equity)} r={4} className="chart-dot" />}
          {p && hover !== null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + plotH} className="chart-crosshair" />
              <circle cx={x(hover)} cy={y(p.equity)} r={5} className="chart-dot" />
            </g>
          )}
          <rect
            x={PAD.left}
            y={PAD.top}
            width={plotW}
            height={plotH}
            fill="transparent"
            style={{ cursor: 'pointer' }}
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
            onClick={() => p && navigate(`/trades/${p.row.trade.id}`)}
          />
        </svg>
      )}
      {p && hover !== null && (
        <Tooltip x={x(hover)} y={y(p.equity)} width={width}>
          <div className="muted">
            Trade {hover + 1} · {formatInZone(p.row.trade.exitTime!, timeZone, 'MM/dd/yy HH:mm')}
          </div>
          <div>
            {p.row.trade.symbol} {p.row.trade.direction}: {formatAmount(p.pnl, unit)}
          </div>
          <div>
            Total: <strong>{formatAmount(p.equity, unit)}</strong>
          </div>
        </Tooltip>
      )}
    </div>
  );
}

// ---------- P&L by hour ----------

export interface HourBucket {
  hour: number; // 0–23
  stats: Stats;
}

/** Net P&L per hour of entry: columns up (profit) or down (loss) from zero. */
export function HourChart({ buckets, unit, height = 240 }: { buckets: HourBucket[]; unit: Unit; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  if (!buckets.length) return null;

  // Every hour from the first to the last one with trades, so gaps show as gaps.
  const first = Math.min(...buckets.map((b) => b.hour));
  const lastHour = Math.max(...buckets.map((b) => b.hour));
  const byHour = new Map(buckets.map((b) => [b.hour, b]));
  const hours = Array.from({ length: lastHour - first + 1 }, (_, k) => first + k);

  const nets = buckets.map((b) => b.stats.net);
  const ticks = niceTicks(Math.min(0, ...nets), Math.max(0, ...nets), 4);
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  const band = plotW / hours.length;
  const barW = Math.min(24, band * 0.6);
  const y = (v: number) => PAD.top + ((yMax - v) / (yMax - yMin)) * plotH;
  const everyOther = band < 28;

  /** A column from the zero line to `v`, rounded (4px) only at its far end. */
  const column = (cx: number, v: number) => {
    const x0 = cx - barW / 2;
    const x1 = cx + barW / 2;
    const y0 = y(0);
    const y1 = y(v);
    const r = Math.min(4, Math.abs(y1 - y0), barW / 2);
    const dir = v >= 0 ? 1 : -1; // up = smaller y
    return `M${x0},${y0} V${y1 + dir * r} Q${x0},${y1} ${x0 + r},${y1} H${x1 - r} Q${x1},${y1} ${x1},${y1 + dir * r} V${y0} Z`;
  };

  const hovered = hover !== null ? byHour.get(hover) : undefined;
  const hoverX = hover !== null ? PAD.left + (hours.indexOf(hover) + 0.5) * band : 0;

  return (
    <div ref={ref} className="chart">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label="Net P&L by hour of entry">
          <YAxis ticks={ticks} y={y} width={width} unit={unit} />
          {hours.map((h, k) => {
            const cx = PAD.left + (k + 0.5) * band;
            const b = byHour.get(h);
            return (
              <g key={h}>
                {b && b.stats.net !== 0 && <path d={column(cx, b.stats.net)} className={b.stats.net > 0 ? 'chart-bar-win' : 'chart-bar-loss'} />}
                {(!everyOther || k % 2 === 0) && (
                  <text x={cx} y={height - 8} textAnchor="middle" className="chart-axis-text">
                    {String(h).padStart(2, '0')}
                  </text>
                )}
                {b && (
                  <rect
                    x={cx - band / 2}
                    width={band}
                    y={PAD.top}
                    height={plotH}
                    fill="transparent"
                    onPointerEnter={() => setHover(h)}
                    onPointerLeave={() => setHover(null)}
                  />
                )}
              </g>
            );
          })}
        </svg>
      )}
      {hovered && (
        <Tooltip x={hoverX} y={y(Math.max(0, hovered.stats.net))} width={width}>
          <div className="muted">
            {String(hovered.hour).padStart(2, '0')}:00–{String((hovered.hour + 1) % 24).padStart(2, '0')}:00
          </div>
          <div>
            <strong>{formatAmount(hovered.stats.net, unit)}</strong>
          </div>
          <div>
            {hovered.stats.trades} trade{hovered.stats.trades === 1 ? '' : 's'} · {Math.round((hovered.stats.winRate ?? 0) * 100)}% won
          </div>
        </Tooltip>
      )}
    </div>
  );
}

// ---------- P&L histogram ----------

/** Number of trades per P&L range. Ranges at or above zero are green, below zero red. */
export function HistogramChart({ buckets, unit, height = 240 }: { buckets: HistogramBucket[]; unit: Unit; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  if (!buckets.length) return null;

  // The regular (equal-width) ranges; catch-all "below"/"above" buckets sit one band outside them.
  const regular = buckets.filter((b) => !b.overflow);
  const lo = regular[0].from;
  const hi = regular[regular.length - 1].to;
  const size = regular[0].to - regular[0].from;
  const offset = buckets[0].overflow === 'below' ? 1 : 0;
  const maxCount = Math.max(...buckets.map((b) => b.count));
  const yTicks = niceTicks(0, maxCount, 4).filter((t) => Number.isInteger(t));
  const yMax = yTicks[yTicks.length - 1];
  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  const band = plotW / buckets.length;
  const x = (v: number) => PAD.left + (offset + (v - lo) / size) * band;
  const y = (v: number) => PAD.top + ((yMax - v) / yMax) * plotH;
  const gap = band > 4 ? 2 : 0; // 2px surface gap between touching bars, when there's room
  // Leave room around the "under …" / "…+" labels of the catch-all bars.
  const endLabelRoom = 45;
  const firstX = PAD.left + 0.5 * band;
  const lastX = PAD.left + (buckets.length - 0.5) * band;
  const xTicks = niceTicks(lo, hi, Math.max(2, Math.floor((regular.length * band) / 90))).filter(
    (t) =>
      t >= lo &&
      t <= hi &&
      !(offset && x(t) - firstX < endLabelRoom + 10) &&
      !(buckets[buckets.length - 1].overflow && lastX - x(t) < endLabelRoom),
  );

  /** A bar from the baseline up to `count`, rounded (4px) at the top only. */
  const bar = (x0: number, w: number, count: number) => {
    const y0 = y(0);
    const y1 = y(count);
    const r = Math.min(4, w / 2, y0 - y1);
    return `M${x0},${y0} V${y1 + r} Q${x0},${y1} ${x0 + r},${y1} H${x0 + w - r} Q${x0 + w},${y1} ${x0 + w},${y1 + r} V${y0} Z`;
  };

  const h = hover !== null ? buckets[hover] : null;

  return (
    <div ref={ref} className="chart">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={`Number of trades per P&L range, from ${formatAmount(lo, unit)} to ${formatAmount(hi, unit)}`}>
          <YAxis ticks={yTicks} y={y} width={width} unit={null} />
          {lo < 0 && hi > 0 && <line x1={x(0)} x2={x(0)} y1={PAD.top} y2={PAD.top + plotH} className="chart-zero" />}
          <g className="chart-axis">
            {xTicks.map((t) => (
              <text key={t} x={x(t)} y={height - 8} textAnchor="middle">
                {tickLabel(t, unit)}
              </text>
            ))}
            {buckets.map((b, i) =>
              b.overflow ? (
                <text key={b.overflow} x={PAD.left + (i + 0.5) * band} y={height - 8} textAnchor="middle" className="chart-note">
                  {b.overflow === 'below' ? `under ${tickLabel(b.to, unit)}` : `${tickLabel(b.from, unit)}+`}
                </text>
              ) : null,
            )}
          </g>
          {buckets.map((b, i) => {
            const x0 = PAD.left + i * band + gap / 2;
            const w = Math.max(1, band - gap);
            return (
              <g key={b.from}>
                {b.count > 0 && (
                  <path d={bar(x0, w, b.count)} className={b.from >= 0 ? 'chart-bar-win' : 'chart-bar-loss'} opacity={hover === null || hover === i ? 1 : 0.6} />
                )}
                {b.count > 0 && (
                  <rect
                    x={PAD.left + i * band}
                    width={band}
                    y={PAD.top}
                    height={plotH}
                    fill="transparent"
                    onPointerEnter={() => setHover(i)}
                    onPointerLeave={() => setHover(null)}
                  />
                )}
              </g>
            );
          })}
        </svg>
      )}
      {h && hover !== null && (
        <Tooltip x={PAD.left + (hover + 0.5) * band} y={y(h.count)} width={width}>
          <div className="muted">
            {h.overflow === 'below'
              ? `Under ${formatAmount(h.to, unit)} (lowest ${formatAmount(h.from, unit)})`
              : h.overflow === 'above'
                ? `${formatAmount(h.from, unit)} and up (highest ${formatAmount(h.to, unit)})`
                : `${formatAmount(h.from, unit)} to ${formatAmount(h.to, unit)}`}
          </div>
          <div>
            <strong>
              {h.count} trade{h.count === 1 ? '' : 's'}
            </strong>
          </div>
          <div>Total {formatAmount(h.net, unit)}</div>
        </Tooltip>
      )}
    </div>
  );
}

// ---------- P&L per period (week / month / year) ----------

export interface PeriodBar {
  key: string;
  /** Short axis label, e.g. "Dec" or "12/07". */
  label: string;
  net: number;
  /** Tooltip lines under the amount. */
  title: string;
  lines: string[];
}

/** Net P&L per period: columns up (profit) or down (loss) from zero. Click a column to open it. */
export function PeriodChart({ bars, unit, onOpen, height = 240 }: { bars: PeriodBar[]; unit: Unit; onOpen?: (key: string) => void; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  if (!bars.length) return null;

  const ticks = niceTicks(Math.min(0, ...bars.map((b) => b.net)), Math.max(0, ...bars.map((b) => b.net)), 4);
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  const band = plotW / bars.length;
  const barW = Math.min(24, band * 0.6);
  const y = (v: number) => PAD.top + ((yMax - v) / (yMax - yMin)) * plotH;
  // Label every n-th column so labels never overlap (about 44px each).
  const labelEvery = Math.max(1, Math.ceil(44 / band));

  const column = (cx: number, v: number) => {
    const x0 = cx - barW / 2;
    const x1 = cx + barW / 2;
    const y0 = y(0);
    const y1 = y(v);
    const r = Math.min(4, Math.abs(y1 - y0), barW / 2);
    const dir = v >= 0 ? 1 : -1;
    return `M${x0},${y0} V${y1 + dir * r} Q${x0},${y1} ${x0 + r},${y1} H${x1 - r} Q${x1},${y1} ${x1},${y1 + dir * r} V${y0} Z`;
  };
  const hovered = hover !== null ? bars[hover] : undefined;
  const hoverX = hover !== null ? PAD.left + (hover + 0.5) * band : 0;

  return (
    <div ref={ref} className="chart">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label="Net P&L per period">
          <YAxis ticks={ticks} y={y} width={width} unit={unit} />
          {bars.map((b, k) => {
            const cx = PAD.left + (k + 0.5) * band;
            const faded = hover !== null && hover !== k;
            return (
              <g key={b.key}>
                {b.net !== 0 && <path d={column(cx, b.net)} className={b.net > 0 ? 'chart-bar-win' : 'chart-bar-loss'} opacity={faded ? 0.6 : 1} />}
                {(bars.length - 1 - k) % labelEvery === 0 && (
                  <text x={cx} y={height - 8} textAnchor="middle" className="chart-axis-text">
                    {b.label}
                  </text>
                )}
                <rect
                  x={cx - band / 2}
                  width={band}
                  y={PAD.top}
                  height={plotH}
                  fill="transparent"
                  style={{ cursor: onOpen ? 'pointer' : undefined }}
                  onPointerEnter={() => setHover(k)}
                  onPointerLeave={() => setHover(null)}
                  onClick={() => onOpen?.(b.key)}
                />
              </g>
            );
          })}
        </svg>
      )}
      {hovered && (
        <Tooltip x={hoverX} y={y(Math.max(0, hovered.net))} width={width}>
          <div className="muted">{hovered.title}</div>
          <div>
            <strong>{formatAmount(hovered.net, unit)}</strong>
          </div>
          {hovered.lines.map((l) => (
            <div key={l}>{l}</div>
          ))}
        </Tooltip>
      )}
    </div>
  );
}

// ---------- a rate (0–100%) per period ----------

export interface RateBar {
  key: string;
  /** Short axis label, e.g. "12/07". */
  label: string;
  /** 0..1 */
  rate: number;
  title: string;
  lines: string[];
}

/** A share per period as columns from 0 to 100%, with an optional dashed target line. Click a column to open it. */
export function RateChart({ bars, onOpen, target, height = 220 }: { bars: RateBar[]; onOpen?: (key: string) => void; target?: number; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  if (!bars.length) return null;

  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  const band = plotW / bars.length;
  const barW = Math.min(24, band * 0.6);
  const y = (v: number) => PAD.top + (1 - v) * plotH;
  const labelEvery = Math.max(1, Math.ceil(44 / band));
  const hovered = hover !== null ? bars[hover] : undefined;

  return (
    <div ref={ref} className="chart">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label="Share per period">
          <g className="chart-axis">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className={t === 0 ? 'chart-zero' : 'chart-grid'} />
                <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end">
                  {Math.round(t * 100)}%
                </text>
              </g>
            ))}
          </g>
          {target !== undefined && <line x1={PAD.left} x2={width - PAD.right} y1={y(target)} y2={y(target)} className="chart-target" />}
          {bars.map((b, k) => {
            const cx = PAD.left + (k + 0.5) * band;
            const top = y(b.rate);
            return (
              <g key={b.key}>
                {b.rate > 0 && (
                  <rect x={cx - barW / 2} width={barW} y={top} height={y(0) - top} rx={Math.min(4, barW / 2)} className="chart-bar-rate" opacity={hover !== null && hover !== k ? 0.6 : 1} />
                )}
                {(bars.length - 1 - k) % labelEvery === 0 && (
                  <text x={cx} y={height - 8} textAnchor="middle" className="chart-axis-text">
                    {b.label}
                  </text>
                )}
                <rect
                  x={cx - band / 2}
                  width={band}
                  y={PAD.top}
                  height={plotH}
                  fill="transparent"
                  style={{ cursor: onOpen ? 'pointer' : undefined }}
                  onPointerEnter={() => setHover(k)}
                  onPointerLeave={() => setHover(null)}
                  onClick={() => onOpen?.(b.key)}
                />
              </g>
            );
          })}
        </svg>
      )}
      {hovered && hover !== null && (
        <Tooltip x={PAD.left + (hover + 0.5) * band} y={y(hovered.rate)} width={width}>
          <div className="muted">{hovered.title}</div>
          <div>
            <strong>{Math.round(hovered.rate * 100)}%</strong>
          </div>
          {hovered.lines.map((l) => (
            <div key={l}>{l}</div>
          ))}
        </Tooltip>
      )}
    </div>
  );
}

// ---------- scatter ----------

const SCATTER_PAD = { top: 12, right: 16, bottom: 46, left: 76 };
/** How close (px) the pointer must be to a point to pick it: well over the dot, so it's easy to hit. */
const PICK_RADIUS = 28;

interface ScatterProps {
  points: ScatterPoint[];
  x: ScatterAxis;
  y: ScatterAxis;
  unit: Unit;
  timeZone: string;
  fit: LinearFit | null;
  /** The line of best fit, and bands at ±1 SD (1) or ±1 and ±2 SD (2). */
  showFit: boolean;
  bands: 0 | 1 | 2;
  height?: number;
}

/**
 * One dot per trade. Hover for the trade (the nearest dot to the pointer), click to open it.
 * Optionally the least-squares line, with bands one and two residual SDs above and below it.
 */
export function ScatterChart({ points, x: xAxis, y: yAxis, unit, timeZone, fit, showFit, bands, height = 340 }: ScatterProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const navigate = useNavigate();
  const plotW = Math.max(0, width - SCATTER_PAD.left - SCATTER_PAD.right);
  const plotH = height - SCATTER_PAD.top - SCATTER_PAD.bottom;

  const { xTicks, yTicks, px, py } = useMemo(() => {
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const p of points) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
    const xTicks = scatterTicks(xAxis.kind, x0, x1);
    const yTicks = scatterTicks(yAxis.kind, y0, y1);
    const xs = (v: number) => SCATTER_PAD.left + ((v - xTicks[0]) / (xTicks[xTicks.length - 1] - xTicks[0])) * plotW;
    const ys = (v: number) => SCATTER_PAD.top + ((yTicks[yTicks.length - 1] - v) / (yTicks[yTicks.length - 1] - yTicks[0])) * plotH;
    return { xTicks, yTicks, px: points.map((p) => xs(p.x)), py: points.map((p) => ys(p.y)) };
  }, [points, xAxis.kind, yAxis.kind, plotW, plotH]);

  const xMin = xTicks[0];
  const xMax = xTicks[xTicks.length - 1];
  const yMin = yTicks[0];
  const yMax = yTicks[yTicks.length - 1];
  const xs = (v: number) => SCATTER_PAD.left + ((v - xMin) / (xMax - xMin)) * plotW;
  const ys = (v: number) => SCATTER_PAD.top + ((yMax - v) / (yMax - yMin)) * plotH;
  const clipId = `scatter-clip-${useId().replace(/:/g, '')}`;

  function onMove(e: React.PointerEvent<SVGRectElement>) {
    const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
    const mx = e.clientX - box.left;
    const my = e.clientY - box.top;
    let best = -1;
    let bestD = PICK_RADIUS * PICK_RADIUS;
    for (let i = 0; i < px.length; i++) {
      const d = (px[i] - mx) ** 2 + (py[i] - my) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    setHover(best >= 0 ? best : null);
  }

  // The fit line and its bands, across the plot (clipped to it).
  const fitAt = (v: number) => (fit ? fit.intercept + fit.slope * v : 0);
  const band = (k: number) =>
    fit
      ? `M${xs(xMin)},${ys(fitAt(xMin) + k * fit.sd)}L${xs(xMax)},${ys(fitAt(xMax) + k * fit.sd)}L${xs(xMax)},${ys(fitAt(xMax) - k * fit.sd)}L${xs(xMin)},${ys(fitAt(xMin) - k * fit.sd)}Z`
      : '';
  const p = hover !== null ? points[hover] : null;
  const xLabel = (v: number) => scatterTick(xAxis.kind, v, unit, timeZone);
  const yLabel = (v: number) => scatterTick(yAxis.kind, v, unit, timeZone);

  return (
    <div ref={ref} className="chart">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={`Scatter plot of ${points.length} trades: ${yAxis.label} against ${xAxis.label}`}>
          <defs>
            <clipPath id={clipId}>
              <rect x={SCATTER_PAD.left} y={SCATTER_PAD.top} width={plotW} height={plotH} />
            </clipPath>
          </defs>
          <g className="chart-axis">
            {yTicks.map((t) => (
              <g key={`y${t}`}>
                <line x1={SCATTER_PAD.left} x2={width - SCATTER_PAD.right} y1={ys(t)} y2={ys(t)} className={t === 0 && yAxis.kind !== 'date' ? 'chart-zero' : 'chart-grid'} />
                <text x={SCATTER_PAD.left - 8} y={ys(t)} dy="0.32em" textAnchor="end">
                  {yLabel(t)}
                </text>
              </g>
            ))}
            {xTicks.map((t, i) => (
              <g key={`x${t}`}>
                <line x1={xs(t)} x2={xs(t)} y1={SCATTER_PAD.top} y2={SCATTER_PAD.top + plotH} className={t === 0 && xAxis.kind !== 'date' ? 'chart-zero' : 'chart-grid'} />
                <text x={xs(t)} y={SCATTER_PAD.top + plotH + 16} textAnchor={i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'}>
                  {xLabel(t)}
                </text>
              </g>
            ))}
            <text x={SCATTER_PAD.left + plotW / 2} y={height - 6} textAnchor="middle" className="chart-axis-title">
              {xAxis.label}
            </text>
            <text transform={`translate(14 ${SCATTER_PAD.top + plotH / 2}) rotate(-90)`} textAnchor="middle" className="chart-axis-title">
              {yAxis.label}
            </text>
          </g>
          <g clipPath={`url(#${clipId})`}>
            {fit && showFit && bands === 2 && <path d={band(2)} className="chart-band-2" />}
            {fit && showFit && bands >= 1 && <path d={band(1)} className="chart-band" />}
            <g className="chart-scatter">
              {points.map((pt, i) => (
                <circle key={pt.row.trade.id} cx={px[i]} cy={py[i]} r={4} />
              ))}
            </g>
            {fit && showFit && <line x1={xs(xMin)} x2={xs(xMax)} y1={ys(fitAt(xMin))} y2={ys(fitAt(xMax))} className="chart-fit" />}
          </g>
          {p && hover !== null && <circle cx={px[hover]} cy={py[hover]} r={6} className="chart-dot" pointerEvents="none" />}
          <rect
            x={SCATTER_PAD.left}
            y={SCATTER_PAD.top}
            width={plotW}
            height={plotH}
            fill="transparent"
            style={{ cursor: p ? 'pointer' : 'default' }}
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
            onClick={() => p && navigate(`/trades/${p.row.trade.id}`)}
          />
        </svg>
      )}
      {p && hover !== null && (
        <Tooltip x={px[hover]} y={py[hover]} width={width}>
          <div className="muted">
            {formatInZone(p.row.trade.entryTime, timeZone, 'MM/dd/yy HH:mm')} · {p.row.trade.symbol} {p.row.trade.direction}
          </div>
          <div>
            {xAxis.label}: <strong>{scatterValue(xAxis.kind, p.x, unit, timeZone)}</strong>
          </div>
          <div>
            {yAxis.label}: <strong>{scatterValue(yAxis.kind, p.y, unit, timeZone)}</strong>
          </div>
          <div className="muted small">Click to open the trade</div>
        </Tooltip>
      )}
    </div>
  );
}
