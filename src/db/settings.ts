/**
 * Typed access to the key/value `settings` table.
 * Each setting has a default, used until the user changes it.
 */
import { newBase, nowIso, seedIdFor } from '../domain/ids';
import { browserTimeZone } from '../domain/time';
import type { ScatterAxisId, ScatterFit } from '../domain/scatter';
import type { ChecklistItem } from '../domain/types';
import { SCHEMA_VERSION, type JournalDB } from './schema';

/** A scatter plot card on the Stats page: what goes across, what goes up, and the line of best fit. */
export interface ScatterPlotConfig {
  id: string;
  x: ScatterAxisId;
  y: ScatterAxisId;
  fit: ScatterFit;
}

export interface TagBreakdownConfig {
  id: string;
  /** 'all', a tag category id, or '__uncategorized__' for tags without a group. */
  group: string;
}

/** A prompt for the AI coach export (see ui/coach/prompts.ts). */
export interface CoachPrompt {
  id: string;
  name: string;
  text: string;
}

export interface Settings {
  /** IANA timezone for displaying times and assigning trades to calendar days. */
  displayTimeZone: string;
  /** Dollars per contract per side, used when a fill has no commission in the export. */
  defaultFeePerContract: number;
  /** Result of navigator.storage.persist(); null = not asked yet. */
  storagePersisted: boolean | null;
  /** Show P&L and MAE/MFE in points (per contract, before fees) or dollars (net). */
  amountUnit: 'points' | 'dollars';
  /** When the database was last exported (UTC ISO), null = never. */
  lastBackupAt: string | null;
  /** Last account typed on the import page. */
  lastImportAccount: string;
  /** The accounts chosen in the top bar's account switch; every page shows only their trades. Empty = all accounts. */
  accountFilter: string[];
  /** Ids of the stats, charts and breakdowns the user turned off on the Stats page (see ui/statsCatalog.ts). */
  statsHidden: string[];
  /** The tag breakdown cards on the Stats page, in order: each shows all tags or one tag group. */
  tagBreakdowns: TagBreakdownConfig[];
  /** The scatter plot cards on the Stats page, in order. */
  scatterPlots: ScatterPlotConfig[];
  /** The AI coach prompts, in order; null = the built-in defaults (ui/coach/prompts.ts). */
  coachPrompts: CoachPrompt[] | null;
  /** What the coach export includes; missing fields use DEFAULT_COACH_OPTIONS. */
  coachOptions: { includeNotes?: boolean; includeTrades?: boolean; maxTrades?: number };
  /** The day checklist, in order, ticked on each day's journal entry. */
  dayChecklist: ChecklistItem[];
  schemaVersion: number;
}

/** The starter day checklist of a new journal. */
export const DEFAULT_DAY_CHECKLIST: ChecklistItem[] = [
  { id: 'default-alarm', label: 'Set alarm to stop trading' },
  { id: 'default-calendar', label: 'Check economic calendar' },
  { id: 'default-news', label: 'Check news' },
  { id: 'default-levels', label: 'Mark levels' },
  { id: 'default-scenarios', label: 'Write out three scenario plan' },
  { id: 'default-good-loss', label: 'Mentally rehearse a good loss' },
  { id: 'default-sim-open', label: 'Trade in simulator for opening' },
];

export const SETTING_DEFAULTS: Settings = {
  displayTimeZone: browserTimeZone(),
  defaultFeePerContract: 1.9,
  storagePersisted: null,
  amountUnit: 'dollars',
  lastBackupAt: null,
  lastImportAccount: '',
  accountFilter: [],
  // A new user sees the summary, highlights, equity curve, tag pies and the playbook and
  // time-of-day breakdowns; the rest is one tick away in "Choose stats".
  statsHidden: [
    'directionPie',
    'outcomePie',
    'byGrade',
    'byWeekday',
    'byDuration',
    'byContract',
    'bySize',
    'histogram',
    'streaks',
    'maxRunup',
    'avgR',
    'sharpe',
    'sortino',
    'calmar',
  ],
  tagBreakdowns: [{ id: 'tags-1', group: 'all' }],
  scatterPlots: [{ id: 'scatter-1', x: 'mae', y: 'pnl', fit: 'sd1' }],
  coachPrompts: null,
  coachOptions: {},
  dayChecklist: DEFAULT_DAY_CHECKLIST,
  schemaVersion: SCHEMA_VERSION,
};

export async function getSetting<K extends keyof Settings>(db: JournalDB, key: K): Promise<Settings[K]> {
  const row = await db.settings.where('key').equals(key).first();
  return row && !row.deleted ? (row.value as Settings[K]) : SETTING_DEFAULTS[key];
}

export async function getAllSettings(db: JournalDB): Promise<Settings> {
  const rows = await db.settings.toArray();
  const result = { ...SETTING_DEFAULTS };
  for (const row of rows) {
    if (!row.deleted && row.key in result) (result as Record<string, unknown>)[row.key] = row.value;
  }
  return result;
}

export async function setSetting<K extends keyof Settings>(db: JournalDB, key: K, value: Settings[K]): Promise<void> {
  const existing = await db.settings.where('key').equals(key).first();
  if (existing) {
    await db.settings.update(existing.id, { value, updatedAt: nowIso(), deleted: false });
  } else {
    await db.settings.add({ ...newBase(seedIdFor('settings', key)), key, value });
  }
}
