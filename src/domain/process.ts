/**
 * Process: did a trade follow its playbook? Pure functions, no database.
 *
 * A trade is judged only once it is marked Reviewed (before that it is "not rated"):
 * - followed: it has a playbook, and every item of that playbook's checklist is ticked.
 * - broken:   it has no playbook, or some checklist item is not ticked.
 * - not rated: not reviewed yet, or its playbook has an empty checklist.
 *
 * The checklist a trade is judged against is the one saved on the trade when it was last
 * ticked or reviewed (journal.checklistSnapshot), so adding an item to a playbook later
 * doesn't turn old trades into broken ones. Without a snapshot, the playbook's checklist
 * as it is now is used.
 *
 * Combined with the outcome (win: P&L > 0, loss: < 0 in the chosen unit) this gives four
 * kinds of trade: good wins, good losses, bad wins and bad losses.
 */
import { periodStart } from './dayStats';
import { computeStats, type Stats } from './stats';
import { pnlIn, type TradeRow, type Unit } from './tradeRows';
import type { ChecklistItem, Playbook, TradeJournal } from './types';

export type Process = 'followed' | 'broken';

export interface ProcessJudgement {
  /** null = not rated. */
  process: Process | null;
  /** The checklist items not ticked (empty when followed, not rated, or without a playbook). */
  skipped: ChecklistItem[];
}

const NOT_RATED: ProcessJudgement = { process: null, skipped: [] };

/** The checklist a trade is judged against: its snapshot, or else its playbook's checklist now. */
export function checklistFor(journal: TradeJournal | null, playbook: Playbook | undefined): ChecklistItem[] {
  return journal?.checklistSnapshot ?? playbook?.checklist ?? [];
}

export function judgeProcess(journal: TradeJournal | null, playbook: Playbook | undefined): ProcessJudgement {
  if (!journal?.reviewedAt) return NOT_RATED;
  if (!journal.playbookId) return { process: 'broken', skipped: [] };
  const items = checklistFor(journal, playbook);
  if (!items.length) return NOT_RATED;
  const ticked = new Set(journal.checklist.map((c) => c.id));
  const skipped = items.filter((i) => !ticked.has(i.id));
  return { process: skipped.length ? 'broken' : 'followed', skipped };
}

// ---------- the 2×2 grid ----------

export type Quadrant = 'goodWin' | 'goodLoss' | 'badWin' | 'badLoss';

export const QUADRANTS: { id: Quadrant; label: string; process: Process; outcome: 'win' | 'loss' }[] = [
  { id: 'goodWin', label: 'Good wins', process: 'followed', outcome: 'win' },
  { id: 'goodLoss', label: 'Good losses', process: 'followed', outcome: 'loss' },
  { id: 'badWin', label: 'Bad wins', process: 'broken', outcome: 'win' },
  { id: 'badLoss', label: 'Bad losses', process: 'broken', outcome: 'loss' },
];

export interface ProcessSummary {
  /** Closed trades that are rated (followed or broken). */
  rated: number;
  /** Closed trades not rated yet (not reviewed, or a playbook without a checklist). */
  unrated: number;
  /** Share of rated trades that followed their playbook; null without rated trades. */
  rate: number | null;
  followed: Stats;
  broken: Stats;
  cells: Record<Quadrant, Stats>;
}

const closedRows = (rows: TradeRow[]) => rows.filter((r) => r.trade.status === 'closed');

export function processSummary(rows: TradeRow[], unit: Unit): ProcessSummary {
  const closed = closedRows(rows);
  const followed = closed.filter((r) => r.process === 'followed');
  const broken = closed.filter((r) => r.process === 'broken');
  const rated = followed.length + broken.length;
  const sign = (r: TradeRow) => Math.sign(pnlIn(r, unit) ?? 0);
  const cell = (list: TradeRow[], s: number) => computeStats(list.filter((r) => sign(r) === s), unit);
  return {
    rated,
    unrated: closed.length - rated,
    rate: rated ? followed.length / rated : null,
    followed: computeStats(followed, unit),
    broken: computeStats(broken, unit),
    cells: { goodWin: cell(followed, 1), goodLoss: cell(followed, -1), badWin: cell(broken, 1), badLoss: cell(broken, -1) },
  };
}

// ---------- what skipping costs ----------

/** In the skipped-items ranking, the row for trades without a playbook. */
export const NO_PLAYBOOK_KEY = '__no_playbook__';

export interface SkippedItem {
  /** The checklist item's id, or NO_PLAYBOOK_KEY. */
  id: string;
  label: string;
  /** Rated trades whose checklist had this item (for NO_PLAYBOOK_KEY: all rated trades). */
  applicable: number;
  /** Stats of the trades where it was skipped. */
  stats: Stats;
}

/** Each checklist item that was skipped on a rated trade, most often skipped first. */
export function skippedItems(rows: TradeRow[], unit: Unit, playbookById: Map<string, Playbook>): SkippedItem[] {
  const rated = closedRows(rows).filter((r) => r.process !== null);
  const groups = new Map<string, { label: string; applicable: number; skippedOn: TradeRow[] }>();
  const group = (id: string, label: string) => {
    let g = groups.get(id);
    if (!g) groups.set(id, (g = { label, applicable: 0, skippedOn: [] }));
    return g;
  };
  for (const r of rated) {
    if (!r.playbookId) {
      group(NO_PLAYBOOK_KEY, 'No playbook chosen').skippedOn.push(r);
      continue;
    }
    const skipped = new Set(r.skippedItems.map((i) => i.id));
    for (const item of checklistFor(r.journal, playbookById.get(r.playbookId))) {
      const g = group(item.id, item.label);
      g.applicable++;
      if (skipped.has(item.id)) g.skippedOn.push(r);
    }
  }
  const noPlaybook = groups.get(NO_PLAYBOOK_KEY);
  if (noPlaybook) noPlaybook.applicable = rated.length;
  // Name each item as its playbook calls it now, if it still has it.
  const currentLabel = new Map([...playbookById.values()].flatMap((p) => p.checklist.map((i) => [i.id, i.label] as const)));
  return [...groups.entries()]
    .filter(([, g]) => g.skippedOn.length > 0)
    .map(([id, g]) => ({ id, label: currentLabel.get(id) ?? g.label, applicable: g.applicable, stats: computeStats(g.skippedOn, unit) }))
    .sort((a, b) => b.stats.trades - a.stats.trades || a.stats.net - b.stats.net);
}

// ---------- per playbook ----------

export interface PlaybookProcess {
  playbookId: string;
  summary: ProcessSummary;
}

/** The process summary of each playbook with rated trades, most rated trades first. */
export function processByPlaybook(rows: TradeRow[], unit: Unit): PlaybookProcess[] {
  const byPlaybook = new Map<string, TradeRow[]>();
  for (const r of rows) {
    if (!r.playbookId) continue;
    const list = byPlaybook.get(r.playbookId) ?? [];
    list.push(r);
    byPlaybook.set(r.playbookId, list);
  }
  return [...byPlaybook.entries()]
    .map(([playbookId, list]) => ({ playbookId, summary: processSummary(list, unit) }))
    .filter((p) => p.summary.rated > 0)
    .sort((a, b) => b.summary.rated - a.summary.rated);
}

// ---------- over time ----------

export interface ProcessWeek {
  /** First day of the week (as on the Days calendar), "YYYY-MM-DD". */
  start: string;
  rated: number;
  followed: number;
  rate: number;
}

/** The process rate per week (by trading date), oldest first; weeks without rated trades are left out. */
export function processByWeek(rows: TradeRow[]): ProcessWeek[] {
  const weeks = new Map<string, ProcessWeek>();
  for (const r of closedRows(rows)) {
    if (r.process === null) continue;
    const start = periodStart(r.trade.tradingDate, 'week');
    const w = weeks.get(start) ?? { start, rated: 0, followed: 0, rate: 0 };
    w.rated++;
    if (r.process === 'followed') w.followed++;
    w.rate = w.followed / w.rated;
    weeks.set(start, w);
  }
  return [...weeks.values()].sort((a, b) => a.start.localeCompare(b.start));
}
