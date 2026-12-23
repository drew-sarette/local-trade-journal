/**
 * Timezone helpers. Everything is stored in UTC; these convert for display and dates.
 * Timezones use IANA names like "America/Chicago" (these handle daylight saving correctly).
 */
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

/** The browser's own timezone, e.g. "America/Chicago". */
export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Calendar date ("YYYY-MM-DD") of a UTC instant, as seen in `timeZone`. */
export function dateInZone(isoUtc: string, timeZone: string): string {
  return formatInTimeZone(isoUtc, timeZone, 'yyyy-MM-dd');
}

/** Format a UTC instant for display, e.g. "12/08/2026 09:44:07". */
export function formatInZone(isoUtc: string, timeZone: string, pattern = 'MM/dd/yyyy HH:mm:ss'): string {
  return formatInTimeZone(isoUtc, timeZone, pattern);
}

/**
 * Convert a wall-clock time in `timeZone` to a UTC ISO string.
 * `local` must be "YYYY-MM-DDTHH:mm:ss" (optionally with ".SSS").
 */
export function zonedToUtc(local: string, timeZone: string): string {
  return fromZonedTime(local, timeZone).toISOString();
}

/** Minutes → "UTC-6", "UTC+5:30", "UTC". */
export function formatOffset(minutes: number): string {
  if (minutes === 0) return 'UTC';
  const sign = minutes < 0 ? '-' : '+';
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `UTC${sign}${h}${m ? ':' + String(m).padStart(2, '0') : ''}`;
}

/** "1h 2m 3s", "45s". */
export function formatDuration(seconds: number | null): string {
  if (seconds === null) return '';
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = s % 60;
  return [h && `${h}h`, m && `${m}m`, `${rest}s`].filter(Boolean).join(' ');
}

/** Minutes since midnight in the display timezone (9:30 → 570). */
export function minuteOfDay(isoUtc: string, timeZone: string): number {
  const [h, m] = formatInZone(isoUtc, timeZone, 'HH:mm').split(':').map(Number);
  return h * 60 + m;
}
