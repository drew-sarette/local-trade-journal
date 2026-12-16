/**
 * Parse a Tradovate Fills CSV into plain fill objects. No database access here.
 *
 * Timestamps: the export has two columns: `_timestamp` (UTC) and `Timestamp` (the user's
 * local time). We store the UTC one. Comparing the two tells us which timezone the
 * export used (e.g. "UTC-6" = US Central in winter), which we show in the import summary.
 * If a future export lacks the UTC column, we fall back to the local column interpreted
 * in `fallbackTimeZone` and warn about it.
 */
import Papa from 'papaparse';
import { symbolToRoot } from '../domain/contracts';
import type { Fill } from '../domain/types';
import { formatOffset, zonedToUtc } from '../domain/time';
import { OTHER_TRADOVATE_REPORTS, REQUIRED_FILLS_COLUMNS, TRADOVATE_FILLS_COLUMNS as COL } from './tradovateColumns';

/** A parsed fill: everything except the database fields and import batch. */
export type ParsedFill = Omit<Fill, 'id' | 'createdAt' | 'updatedAt' | 'deleted' | 'importBatchId'>;

export interface ParseResult {
  fills: ParsedFill[];
  /** Tick size per product root as reported by the file (used for unknown products). */
  tickSizes: Record<string, number>;
  /** Distinct offsets found, e.g. ["UTC-6"] (two values if the file spans a DST change). */
  detectedOffsets: string[];
  warnings: string[];
  /** Set when the file is not a Fills export at all; `fills` is then empty. */
  error: string | null;
}

export function parseTradovateFills(csvText: string, fallbackTimeZone: string): ParseResult {
  const result: ParseResult = { fills: [], tickSizes: {}, detectedOffsets: [], warnings: [], error: null };

  const parsed = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: true,
    // Strip a possible byte-order mark and stray spaces from header names.
    transformHeader: (h) => h.replace(/^﻿/, '').trim(),
    transform: (v) => v.trim(),
  });
  const headers = parsed.meta.fields ?? [];

  // Is this the right kind of file?
  const missing = REQUIRED_FILLS_COLUMNS.filter((c) => !headers.includes(c));
  if (missing.length > 0) {
    const other = OTHER_TRADOVATE_REPORTS.find((r) => headers.includes(r.column));
    result.error = other
      ? `This looks like a Tradovate "${other.name}" report. Please export the "Fills" report instead.`
      : `Not a Tradovate Fills export (missing columns: ${missing.join(', ')}).`;
    return result;
  }

  const hasUtc = headers.includes(COL.utcTime);
  if (!hasUtc) {
    result.warnings.push(
      `No "${COL.utcTime}" column: times were read from "${COL.localTime}" assuming ${fallbackTimeZone}.`,
    );
  }

  const offsets = new Set<number>();
  parsed.data.forEach((row, index) => {
    const line = index + 2; // +1 for header, +1 for 1-based line numbers
    const problem = (msg: string) => result.warnings.push(`Line ${line}: ${msg} — row skipped.`);

    const side = row[COL.side]?.toLowerCase();
    if (side !== 'buy' && side !== 'sell') return problem(`unknown side "${row[COL.side]}"`);

    const qty = Number(row[COL.qty]);
    const price = Number(row[COL.price]);
    if (!(qty > 0) || !Number.isFinite(price)) return problem('invalid quantity or price');

    // --- time ---
    const localIso = parseLocalTimestamp(row[COL.localTime]);
    let time: string | null = null;
    if (hasUtc) {
      time = parseUtcTimestamp(row[COL.utcTime]);
      if (time && localIso) {
        // Offset = local wall clock − UTC, in minutes (rounded: local time has no milliseconds).
        const diffMs = Date.parse(localIso + 'Z') - Date.parse(time);
        offsets.add(Math.round(diffMs / 60000 / 15) * 15);
      }
    } else if (localIso) {
      time = zonedToUtc(localIso, fallbackTimeZone);
    }
    if (!time) return problem('invalid timestamp');

    const contract = row[COL.contract].toUpperCase();
    const root = (row[COL.product] || symbolToRoot(contract)).toUpperCase();
    const commissionText = row[COL.commission] ?? '';
    const commission = commissionText === '' ? null : Number(commissionText);
    const tick = Number(row[COL.tickSize]);
    if (tick > 0) result.tickSizes[root] = tick;

    result.fills.push({
      source: 'tradovate',
      externalId: row[COL.fillId],
      orderId: row[COL.orderId] ?? '',
      account: row[COL.account] ?? '',
      symbol: contract,
      root,
      side,
      qty,
      price,
      time,
      commission: commission !== null && Number.isFinite(commission) ? commission : null,
    });
  });

  result.detectedOffsets = [...offsets].sort((a, b) => a - b).map(formatOffset);
  for (const e of parsed.errors) result.warnings.push(`CSV problem on line ${(e.row ?? 0) + 2}: ${e.message}`);
  return result;
}

/** "2026-12-08 15:44:07.518Z" → "2026-12-08T15:44:07.518Z" (null if invalid). */
function parseUtcTimestamp(text: string | undefined): string | null {
  if (!text) return null;
  let s = text.replace(' ', 'T');
  if (!/[zZ]|[+-]\d\d:?\d\d$/.test(s)) s += 'Z'; // treat as UTC if no zone marker
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

/** "12/08/2026 09:44:07" → "2026-12-08T09:44:07" (wall clock, no zone). Null if invalid. */
function parseLocalTimestamp(text: string | undefined): string | null {
  const m = text?.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2}):(\d{2})$/);
  if (!m) return null;
  const [, mo, d, y, h, mi, s] = m;
  return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}T${h.padStart(2, '0')}:${mi}:${s}`;
}
