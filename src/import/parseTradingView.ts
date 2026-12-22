/**
 * Parse a TradingView chart export ("Export chart data…" → CSV) into bars of any size:
 * seconds, minutes, hours, days. The bar size is the most common gap between bars (some
 * gaps are longer: market breaks, and second charts leave out bars where nothing traded).
 * No database access here.
 *
 * TradingView writes `time` either as a Unix timestamp in seconds (the default; always UTC)
 * or as an ISO date with an offset ("ISO time" option). Both are handled. Extra columns
 * (Volume, indicator plots) are ignored.
 */
import Papa from 'papaparse';
import { symbolToRoot } from '../domain/contracts';

/** Column mapping for TradingView exports. Fix names HERE if TradingView changes them. */
export const TRADINGVIEW_COLUMNS = {
  time: 'time',
  open: 'open',
  high: 'high',
  low: 'low',
  close: 'close',
} as const;

export interface ParsedBar {
  time: string; // bar open time, UTC ISO
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface BarParseResult {
  bars: ParsedBar[];
  /** Bar size in seconds (10, 60, 3600…), or null when there are too few bars to tell. */
  barSeconds: number | null;
  warnings: string[];
  error: string | null;
}

export function parseTradingViewBars(csvText: string): BarParseResult {
  const result: BarParseResult = { bars: [], barSeconds: null, warnings: [], error: null };
  const parsed = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: true,
    // TradingView headers are lowercase; normalise in case of "Time"/"Open".
    transformHeader: (h) => h.replace(/^﻿/, '').trim().toLowerCase(),
    transform: (v) => v.trim(),
  });
  const headers = parsed.meta.fields ?? [];
  const missing = Object.values(TRADINGVIEW_COLUMNS).filter((c) => !headers.includes(c));
  if (missing.length) {
    result.error = `Not a TradingView chart export (missing columns: ${missing.join(', ')}).`;
    return result;
  }

  parsed.data.forEach((row, index) => {
    const line = index + 2;
    const time = parseBarTime(row[TRADINGVIEW_COLUMNS.time]);
    const [open, high, low, close] = (['open', 'high', 'low', 'close'] as const).map((k) => Number(row[TRADINGVIEW_COLUMNS[k]]));
    if (!time) return void result.warnings.push(`Line ${line}: invalid time — row skipped.`);
    if (![open, high, low, close].every(Number.isFinite) || high < low) {
      return void result.warnings.push(`Line ${line}: invalid prices — row skipped.`);
    }
    result.bars.push({ time, open, high, low, close });
  });

  result.bars.sort((a, b) => (a.time < b.time ? -1 : 1));
  // Drop repeated bars (the same time twice), keeping the last.
  result.bars = result.bars.filter((b, i, all) => i + 1 === all.length || all[i + 1].time !== b.time);
  if (result.bars.length < 2) {
    if (!result.error) result.error = 'The file needs at least 2 bars to tell their size.';
    result.bars = [];
    return result;
  }
  result.barSeconds = typicalSpacingMs(result.bars) / 1000;
  return result;
}

/** Unix seconds ("1797420540") or an ISO date with offset → UTC ISO string. */
function parseBarTime(text: string | undefined): string | null {
  if (!text) return null;
  const ms = /^\d+$/.test(text) ? Number(text) * 1000 : Date.parse(text);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/** The most common gap between consecutive bars (market breaks make some gaps longer). */
function typicalSpacingMs(bars: ParsedBar[]): number {
  const counts = new Map<number, number>();
  for (let i = 1; i < bars.length; i++) {
    const gap = Date.parse(bars[i].time) - Date.parse(bars[i - 1].time);
    counts.set(gap, (counts.get(gap) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/**
 * Guess the product root from a TradingView file name, e.g.
 * "CME_MINI_NQ1!, 1.csv" → "NQ", "CME_MINI_MNQZ2026, 1.csv" → "MNQ". Null if unclear.
 */
export function rootFromTradingViewFileName(fileName: string): string | null {
  const symbolPart = fileName.replace(/\.csv$/i, '').split(',')[0].trim(); // "CME_MINI_NQ1!"
  const ticker = symbolPart.split(/[_:]/).pop()?.toUpperCase() ?? ''; // "NQ1!"
  const withoutContinuous = ticker.replace(/\d*!$/, ''); // "NQ1!" → "NQ"
  if (!withoutContinuous) return null;
  const root = symbolToRoot(withoutContinuous);
  return /^[A-Z0-9]+$/.test(root) ? root : null;
}
