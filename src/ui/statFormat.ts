/** Formatting of stat values (shared by the Stats page and its cards). */
import type { Unit } from '../domain/tradeRows';
import { formatAmount } from './format';

/** 0.634 → "63%"; null → "—". */
export const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`);
/** Profit factor: "1.56", "∞" or "—". */
export const pf = (x: number | null) => (x === null ? '—' : x === Infinity ? '∞' : x.toFixed(2));
/** An amount in the unit, or "—". */
export const amount = (x: number | null, unit: Unit) => (x === null ? '—' : formatAmount(x, unit));
/** A ratio to 2 decimals, or "—". */
export const ratio = (x: number | null) => (x === null ? '—' : x.toFixed(2));
/** 9 → "09:00–10:00". */
export const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00–${String((h + 1) % 24).padStart(2, '0')}:00`;
