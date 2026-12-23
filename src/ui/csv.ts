/** CSV files for a spreadsheet (Excel, Numbers, Google Sheets): the trades and the expenses exports. */
import Papa from 'papaparse';

/**
 * Text a spreadsheet would run as a formula (=, +, -, @, or a tab/return first) gets a leading
 * apostrophe, so a note like "=SUM(…)" or "-chased" shows as typed instead of being evaluated.
 */
export function asText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/** A CSV file with a header row: one column per [name, value of a row] pair. Blank for null. */
export function toCsv<T>(rows: T[], columns: [string, (row: T) => string | number | null][]): string {
  const csv = Papa.unparse({
    fields: columns.map(([name]) => name),
    data: rows.map((r) => columns.map(([, value]) => value(r) ?? '')),
  });
  // The byte-order mark tells Excel the file is UTF-8 (for ✓, accents and the like in notes).
  return `\uFEFF${csv}\r\n`;
}
