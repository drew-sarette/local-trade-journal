/**
 * How a scatter axis's numbers are written: tick labels, exact values (tooltips) and
 * differences (the slope of the line of best fit), for each kind of axis.
 */
import type { ScatterAxisKind } from '../domain/scatter';
import { formatInZone } from '../domain/time';
import type { Unit } from '../domain/tradeRows';
import { formatAmount, formatMoney, formatR } from './format';
import { niceTicks } from './components/charts';

const DAY = 86_400_000;

/** "45m", "1h", "1h 30m". */
function minutes(v: number): string {
  const total = Math.round(Math.abs(v));
  const h = Math.floor(total / 60);
  const m = total % 60;
  const text = h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`;
  return v < 0 ? `-${text}` : text;
}

const clock = (v: number) => {
  const m = ((Math.round(v) % 1440) + 1440) % 1440;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
};

const compact = (v: number) => {
  const abs = Math.abs(v);
  if (abs >= 10_000) return `${Math.round(v / 1000)}K`;
  if (abs >= 1000) return `${(v / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.round(v * 100) / 100);
};

/** Round tick values covering [min, max], with steps that suit the kind (15 minutes, a week…). */
export function scatterTicks(kind: ScatterAxisKind, min: number, max: number): number[] {
  const stepped = (steps: number[], unit: number) => {
    const range = max - min || unit;
    const step = steps.map((s) => s * unit).find((s) => s >= range / 5) ?? steps[steps.length - 1] * unit;
    const ticks: number[] = [];
    for (let v = Math.floor(min / step) * step; v < max + step; v += step) {
      ticks.push(v);
      if (v >= max) break;
    }
    return ticks.length > 1 ? ticks : [ticks[0], ticks[0] + step];
  };
  if (kind === 'minutes' || kind === 'timeOfDay') return stepped([1, 2, 5, 10, 15, 30, 60, 120, 180, 240, 360, 720, 1440], 1);
  if (kind === 'date') return stepped([1, 2, 7, 14, 28, 56, 91, 182, 364, 728], DAY);
  return niceTicks(min, max);
}

/** A short tick label. */
export function scatterTick(kind: ScatterAxisKind, v: number, unit: Unit, timeZone: string): string {
  switch (kind) {
    case 'amount':
      return unit === 'dollars' ? (v < 0 ? `-$${compact(-v)}` : `$${compact(v)}`) : compact(v);
    case 'dollars':
      return v < 0 ? `-$${compact(-v)}` : `$${compact(v)}`;
    case 'r':
      return `${compact(v)}R`;
    case 'count':
      return compact(v);
    case 'minutes':
      return minutes(v);
    case 'timeOfDay':
      return clock(v);
    case 'date':
      return formatInZone(new Date(v).toISOString(), timeZone, 'MM/dd/yy');
  }
}

/** An exact value, for the tooltip. */
export function scatterValue(kind: ScatterAxisKind, v: number, unit: Unit, timeZone: string): string {
  switch (kind) {
    case 'amount':
      return formatAmount(v, unit);
    case 'dollars':
      return formatMoney(v);
    case 'r':
      return formatR(v);
    case 'count':
      return String(v);
    case 'minutes':
      return minutes(v);
    case 'timeOfDay':
      return clock(v);
    case 'date':
      return formatInZone(new Date(v).toISOString(), timeZone, 'MM/dd/yyyy');
  }
}

/** A signed difference in the axis's terms, e.g. the slope's change in y ("+$12.40", "-3m", "+0.25R"). */
export function scatterDelta(kind: ScatterAxisKind, v: number, unit: Unit): string {
  const sign = v > 0 ? '+' : '';
  switch (kind) {
    case 'amount':
      return formatAmount(v, unit);
    case 'dollars':
      return `${sign}${formatMoney(v)}`;
    case 'r':
      return `${sign}${formatR(v)}`;
    case 'count':
      return `${sign}${v.toFixed(2)} contracts`;
    case 'minutes':
    case 'timeOfDay':
      return `${sign}${minutes(v)}`;
    case 'date':
      return `${sign}${(v / DAY).toFixed(1)} days`;
  }
}

/** How much x the slope is quoted per, in words: "every 1 point more of MAE", "every hour later in the day"… */
export function slopeStep(kind: ScatterAxisKind, unit: Unit, xLabel: string): { step: number; words: string } {
  const more = (amount: string) => `every ${amount} more of ${xLabel}`;
  switch (kind) {
    case 'amount':
      return unit === 'points' ? { step: 1, words: more('1 point') } : { step: 100, words: more('$100') };
    case 'dollars':
      return { step: 1, words: more('$1') };
    case 'r':
      return { step: 1, words: more('1R') };
    case 'count':
      return { step: 1, words: more('1 contract') };
    case 'minutes':
      return { step: 10, words: more('10 minutes') };
    case 'timeOfDay':
      return { step: 60, words: 'every hour later in the day' };
    case 'date':
      return { step: 30 * DAY, words: 'every 30 days' };
  }
}
