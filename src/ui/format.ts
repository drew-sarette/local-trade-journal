/** Display formatting helpers. */

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** -15.5 → "-$15.50"; null → "". */
export function formatMoney(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : money.format(value);
}

/** Prices/points: up to 6 decimals, but at least 2 ("26534.50", "100.666667"). */
export function formatPrice(value: number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6, useGrouping: false });
}

export function formatR(value: number | null): string {
  return value === null ? '' : `${value.toFixed(2)}R`;
}

/** CSS class for coloring a P&L value. */
export function pnlClass(value: number | null | undefined): string {
  if (!value) return '';
  return value > 0 ? 'win' : 'loss';
}

/** "2026-12-08" → "Tue 12/08/26" (the date itself, no timezone shifting). */
export function formatDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
  return `${weekday} ${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}/${String(y).slice(2)}`;
}
