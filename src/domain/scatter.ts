/**
 * Scatter plots of trades on the Stats page: what each axis can show, and a straight line of
 * best fit with standard-deviation bands. Pure.
 */
import { formatInZone } from './time';
import { pnlIn, excursionIn, type TradeRow, type Unit } from './tradeRows';

export type ScatterAxisId = 'pnl' | 'r' | 'mae' | 'mfe' | 'risk' | 'size' | 'duration' | 'entryTime' | 'date' | 'fees';

/** How an axis's numbers read: an amount in the chosen unit, R, a count, minutes, a time of day, a date, dollars. */
export type ScatterAxisKind = 'amount' | 'r' | 'count' | 'minutes' | 'timeOfDay' | 'date' | 'dollars';

export interface ScatterAxis {
  id: ScatterAxisId;
  label: string;
  kind: ScatterAxisKind;
  /** Shown under the chart when some trades have no value (e.g. no stop, so no R). */
  missing?: string;
  value: (row: TradeRow, unit: Unit, timeZone: string) => number | null;
}

const minutesBetween = (from: string, to: string | null) => (to ? (Date.parse(to) - Date.parse(from)) / 60_000 : null);

export const SCATTER_AXES: ScatterAxis[] = [
  { id: 'pnl', label: 'P&L', kind: 'amount', value: (r, unit) => pnlIn(r, unit) },
  { id: 'r', label: 'R multiple', kind: 'r', missing: 'no initial stop', value: (r) => r.r },
  { id: 'mae', label: 'MAE', kind: 'amount', missing: 'no MAE', value: (r, unit) => excursionIn(r, 'mae', unit) },
  { id: 'mfe', label: 'MFE', kind: 'amount', missing: 'no MFE', value: (r, unit) => excursionIn(r, 'mfe', unit) },
  { id: 'risk', label: 'Initial risk', kind: 'amount', missing: 'no initial stop', value: (r, unit) => initialRisk(r, unit) },
  { id: 'size', label: 'Contracts', kind: 'count', value: (r) => r.trade.totalQty },
  { id: 'duration', label: 'Time in trade', kind: 'minutes', value: (r) => minutesBetween(r.trade.entryTime, r.trade.exitTime) },
  { id: 'entryTime', label: 'Entry time of day', kind: 'timeOfDay', value: (r, _u, tz) => minuteOfDay(r.trade.entryTime, tz) },
  { id: 'date', label: 'Date', kind: 'date', value: (r) => Date.parse(r.trade.entryTime) },
  { id: 'fees', label: 'Fees', kind: 'dollars', value: (r) => r.trade.fees },
];

export const SCATTER_AXIS_BY_ID = new Map(SCATTER_AXES.map((a) => [a.id, a]));

/** Initial risk: |avg entry − stop| per contract in points, or × point value × contracts in dollars. Null without a stop. */
export function initialRisk(row: TradeRow, unit: Unit): number | null {
  const stop = row.journal?.stopPrice ?? null;
  if (stop === null) return null;
  const points = Math.abs(row.trade.avgEntry - stop);
  return unit === 'points' ? points : Math.round(points * row.pointValue * row.trade.totalQty * 100) / 100;
}

/** Minutes since midnight in the display timezone (9:30 → 570). */
export function minuteOfDay(isoUtc: string, timeZone: string): number {
  const [h, m] = formatInZone(isoUtc, timeZone, 'HH:mm').split(':').map(Number);
  return h * 60 + m;
}

export interface ScatterPoint {
  x: number;
  y: number;
  row: TradeRow;
}

/** The closed trades with both values, and how many were left out for lacking one. */
export function scatterPoints(rows: TradeRow[], x: ScatterAxis, y: ScatterAxis, unit: Unit, timeZone: string): { points: ScatterPoint[]; skipped: number } {
  const points: ScatterPoint[] = [];
  let skipped = 0;
  for (const row of rows) {
    if (row.trade.status !== 'closed') continue;
    const vx = x.value(row, unit, timeZone);
    const vy = y.value(row, unit, timeZone);
    if (vx === null || vy === null || !Number.isFinite(vx) || !Number.isFinite(vy)) skipped++;
    else points.push({ x: vx, y: vy, row });
  }
  return { points, skipped };
}

export interface LinearFit {
  n: number;
  /** y = intercept + slope × x */
  slope: number;
  intercept: number;
  /** Pearson correlation, −1 … 1. */
  r: number;
  /** Standard deviation of the residuals (the points' distance above or below the line), n − 2 degrees of freedom. */
  sd: number;
}

/** Least-squares straight line through the points. Null with fewer than 3 points or when every x is the same. */
export function linearFit(points: { x: number; y: number }[]): LinearFit | null {
  const n = points.length;
  if (n < 3) return null;
  let mx = 0;
  let my = 0;
  for (const p of points) {
    mx += p.x;
    my += p.y;
  }
  mx /= n;
  my /= n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of points) {
    const dx = p.x - mx;
    const dy = p.y - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  const sse = Math.max(0, syy - slope * sxy);
  return { n, slope, intercept, r: syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy), sd: Math.sqrt(sse / (n - 2)) };
}

/** What the fit shows: none, the line, or the line with bands at ±1 SD, or ±1 and ±2 SD. */
export type ScatterFit = 'none' | 'line' | 'sd1' | 'sd2';

/** Plain words for a correlation's strength. */
export function correlationWords(r: number): string {
  const a = Math.abs(r);
  const strength = a < 0.1 ? 'no' : a < 0.3 ? 'a weak' : a < 0.5 ? 'a moderate' : 'a strong';
  if (strength === 'no') return 'no straight-line relationship';
  return `${strength} ${r > 0 ? 'positive' : 'negative'} relationship`;
}
