/**
 * The trades list as a CSV file, for a spreadsheet: one row per trade, with both points and
 * dollars (whatever the Points | $ switch shows) and the journal fields. Times are in the
 * display timezone, named in their column headers. Account names are included: the file is
 * for the user, unlike the AI coach export.
 */
import Papa from 'papaparse';
import { formatInZone } from '../domain/time';
import type { TradeRow } from '../domain/tradeRows';
import { tagLabel } from './components/TagChip';
import type { JournalData } from './hooks';

/**
 * Text a spreadsheet would run as a formula (=, +, -, @, or a tab/return first) gets a leading
 * apostrophe, so a note like "=SUM(…)" or "-chased" shows as typed instead of being evaluated.
 */
function asText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function tradesCsv(rows: TradeRow[], data: JournalData, timeZone: string): string {
  const time = (iso: string | null) => (iso ? formatInZone(iso, timeZone, 'yyyy-MM-dd HH:mm:ss') : '');
  const names = (ids: string[], name: (id: string) => string | undefined) => asText(ids.map((id) => name(id) ?? '').filter(Boolean).join(', '));
  const tagText = (id: string) => {
    const t = data.tagById.get(id);
    return t && tagLabel(t, data.categoryById);
  };
  const columns: [string, (r: TradeRow) => string | number | null][] = [
    ['Trade date', (r) => r.trade.tradingDate],
    ['Account', (r) => asText(r.trade.account)],
    ['Instrument', (r) => r.trade.symbol],
    ['Product', (r) => r.trade.root],
    ['Direction', (r) => r.trade.direction],
    ['Status', (r) => r.trade.status],
    ['Contracts', (r) => r.trade.totalQty],
    ['Max position', (r) => r.trade.maxPosition],
    [`Entry time (${timeZone})`, (r) => time(r.trade.entryTime)],
    [`Exit time (${timeZone})`, (r) => time(r.trade.exitTime)],
    ['Duration (s)', (r) => r.trade.durationSec],
    ['Avg entry', (r) => r.trade.avgEntry],
    ['Avg exit', (r) => r.trade.avgExit],
    ['P&L (points per contract)', (r) => r.trade.pnlPoints],
    ['Gross P&L ($)', (r) => r.trade.pnlGross],
    ['Fees ($)', (r) => r.trade.fees],
    ['Net P&L ($)', (r) => r.trade.pnlNet],
    ['Initial stop', (r) => r.journal?.stopPrice ?? null],
    ['R', (r) => r.r],
    ['MAE (points)', (r) => r.maePoints],
    ['MFE (points)', (r) => r.mfePoints],
    ['MAE ($)', (r) => r.maeDollars],
    ['MFE ($)', (r) => r.mfeDollars],
    ['Playbook', (r) => names(r.playbookId ? [r.playbookId] : [], (id) => data.playbookById.get(id)?.name)],
    ['Process', (r) => (r.process === 'followed' ? 'followed' : r.process === 'broken' ? 'not followed' : '')],
    ['Skipped checklist items', (r) => asText(r.skippedItems.map((i) => i.label).join(', '))],
    ['Grade', (r) => names(r.gradeId ? [r.gradeId] : [], (id) => data.gradeById.get(id)?.label)],
    ['Tags', (r) => names(r.ownTagIds, tagText)],
    ['Day tags', (r) => names(r.dayTagIds, tagText)],
    ['Levels', (r) => names(r.levelNameIds, (id) => data.levelNameById.get(id)?.name)],
    ['Reviewed', (r) => (r.journal?.reviewedAt ? 'yes' : 'no')],
    ['Notes', (r) => asText(r.journal?.notes ?? '')],
  ];
  const csv = Papa.unparse({
    fields: columns.map(([name]) => name),
    data: rows.map((r) => columns.map(([, value]) => value(r) ?? '')),
  });
  // The byte-order mark tells Excel the file is UTF-8 (for ✓, accents and the like in notes).
  return `\uFEFF${csv}\r\n`;
}
