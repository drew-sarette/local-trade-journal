/**
 * The coach packet: one Markdown document with instructions for an AI coach and the trading
 * data to coach from (summary stats, trader scorecard, highlights, breakdowns, days, and recent
 * trades with their journal notes). Pasted into an AI chat (Claude, …) or, later, sent to the
 * API. Pure: everything it needs comes in through `CoachInput`.
 *
 * Privacy: account names and numbers are never included. Journal notes and the trade list
 * can be left out (CoachOptions).
 */
import { dayLimitStatus } from '../../domain/dayLimits';
import { dailyResults, daySummary, dayStreaks } from '../../domain/dayStats';
import type { TradeFilter } from '../../domain/filters';
import { entryHour, equityCurve, maxDrawdown } from '../../domain/performance';
import { processByPlaybook, processSummary, QUADRANTS, skippedItems } from '../../domain/process';
import { DURATION_BUCKETS, durationBucket, weekdayOf, WEEKDAYS } from '../../domain/reports';
import { buildScorecard } from '../../domain/scorecard';
import { rText, STREAK_LABELS, STREAK_MIN_TRADES } from '../components/Scorecard';
import { breakdown, breakevenWinRate, computeStats, NONE_KEY, payoffRatio, type Breakdown } from '../../domain/stats';
import { formatInZone, formatDuration } from '../../domain/time';
import { pnlIn, type TradeRow, type Unit } from '../../domain/tradeRows';
import type { Day } from '../../domain/types';
import { instrumentOf } from '../../domain/contracts';
import { findHighlights } from '../components/Highlights';
import { tagLabel } from '../components/TagChip';
import { formatAmount, formatMoney } from '../format';
import type { JournalData } from '../hooks';
import { hourLabel, pct, pf } from '../statFormat';
import { COACH_INSTRUCTIONS } from './prompts';

export interface CoachOptions {
  /** Trade and day journal notes. */
  includeNotes: boolean;
  /** The list of recent trades. */
  includeTrades: boolean;
  /** Most recent trades to list. */
  maxTrades: number;
  /** Most recent days to list with their journal notes. */
  maxDays: number;
}

export const DEFAULT_COACH_OPTIONS: CoachOptions = { includeNotes: true, includeTrades: true, maxTrades: 150, maxDays: 30 };

export interface CoachInput {
  data: JournalData;
  /** The trades to coach on (already filtered). */
  rows: TradeRow[];
  filter: TradeFilter;
  unit: Unit;
  tz: string;
  dayByDate: Map<string, Day>;
  /** Today, YYYY-MM-DD. */
  today: string;
  options: CoachOptions;
  /** The prompt: what to ask the AI to do with the data. Defaults to COACH_INSTRUCTIONS. */
  prompt?: string;
}

export interface CoachPacket {
  text: string;
  closedTrades: number;
  tradesListed: number;
  days: number;
  daysListed: number;
}

/** A trade note longer than this is cut (with "…") so one note can't swamp the packet. */
const TRADE_NOTE_MAX = 300;

export { COACH_INSTRUCTIONS };

export function buildCoachPacket(input: CoachInput): CoachPacket {
  const { data, rows, unit, tz, dayByDate, options } = input;
  const closed = rows.filter((r) => r.trade.status === 'closed');
  const unitName = unit === 'points' ? 'points per contract, before fees' : 'dollars, net of fees';
  const amt = (x: number | null) => (x === null ? '—' : formatAmount(x, unit));
  const tagName = (id: string) => {
    const tag = data.tagById.get(id);
    return tag ? tagLabel(tag, data.categoryById) : null;
  };
  const out: string[] = [];
  const line = (s = '') => out.push(s);

  line('# Trading journal export for coaching');
  line();
  line((input.prompt ?? COACH_INSTRUCTIONS).trim());
  line();
  line('---');
  line();
  line('Below is my journal data: futures day trading.');
  line();

  // ---------- scope ----------
  line('## Scope');
  line(`- Generated: ${input.today}`);
  line(`- Trades: ${describeFilter(input.filter, data)}`);
  line(`- Amounts: ${unitName} (the trade list also has net dollars)`);
  line(`- Times: ${tz}`);
  line();

  if (closed.length === 0) {
    line('No closed trades match this selection.');
    return { text: out.join('\n'), closedTrades: 0, tradesListed: 0, days: 0, daysListed: 0 };
  }

  // ---------- summary ----------
  const s = computeStats(rows, unit);
  const payoff = payoffRatio(s);
  const dd = maxDrawdown(equityCurve(rows, unit))?.amount ?? 0;
  const first = closed.reduce((m, r) => (r.trade.tradingDate < m ? r.trade.tradingDate : m), closed[0].trade.tradingDate);
  const last = closed.reduce((m, r) => (r.trade.tradingDate > m ? r.trade.tradingDate : m), closed[0].trade.tradingDate);
  line('## Summary');
  line(`- Closed trades: ${s.trades} (${first} to ${last})${s.openTrades ? `; ${s.openTrades} still open, not counted` : ''}`);
  line(`- Net P&L: ${amt(s.net)}; fees ${formatMoney(s.fees)}`);
  line(`- Win rate: ${pct(s.winRate)} (${s.wins} won, ${s.losses} lost, ${s.breakeven} breakeven)`);
  line(`- Average win ${amt(s.avgWin)}, average loss ${amt(s.avgLoss)}; payoff ${pf(payoff)}; break-even win rate ${pct(breakevenWinRate(payoff))}`);
  line(`- Expectancy ${amt(s.expectancy)} per trade; profit factor ${pf(s.profitFactor)}`);
  line(`- Largest win ${amt(s.largestWin)}, largest loss ${amt(s.largestLoss)}; max drawdown ${amt(dd ? -dd : 0)}`);
  if (s.rCount) line(`- Average R ${s.avgR?.toFixed(2)}R over ${s.rCount} trades with a stop`);
  line();

  // ---------- scorecard ----------
  const sc = buildScorecard(rows);
  line('## Trader scorecard (in R)');
  if (sc.trades === 0) {
    line('No closed trades with a stop price, so nothing is measured in R.');
  } else {
    line(`Measured from ${sc.trades} of ${sc.closedTrades} closed trades (those with a stop price). R = net P&L ÷ initial risk (|entry − stop| × point value × contracts).`);
    line(`- Net expectancy: ${rText(sc.expectancyR)} per trade (average win ${rText(sc.avgWinR)}, average loss ${rText(sc.avgLossR)})`);
    line(`- Win rate ${pct(sc.winRate)} vs break-even win rate ${pct(sc.breakevenWinRate)} for a payoff of ${pf(sc.payoff)}`);
    const n = (c: number) => `${c} trade${c === 1 ? '' : 's'}`;
    if (sc.winnersMfeR.count)
      line(`- Winners: reached ${rText(sc.winnersMfeR.value, false)} MFE on average, kept ${rText(sc.winnersRealizedR.value, false)} (${pct(sc.capture)}) over ${n(sc.winnersMfeR.count)}`);
    if (sc.winnersMaeR.count) line(`- Winners: average MAE ${rText(sc.winnersMaeR.value, false)} over ${n(sc.winnersMaeR.count)}`);
    if (sc.losersMfeR.count) line(`- Losers: average MFE ${rText(sc.losersMfeR.value, false)} before turning, over ${n(sc.losersMfeR.count)}`);
    line();
    line('### Expectancy of the next trade after a streak (previous trades by entry time, across days)');
    line('| Next trade | Trades | Win rate | Expectancy |');
    line('|---|---:|---:|---:|');
    for (const x of sc.afterStreak)
      line(`| ${STREAK_LABELS[x.id]}${x.id !== 'all' && x.trades < STREAK_MIN_TRADES ? ' (small sample)' : ''} | ${x.trades} | ${pct(x.winRate)} | ${rText(x.expectancyR)} |`);
  }
  line();

  // ---------- highlights ----------
  const hl = findHighlights({ data, rows: closed, unit, tz });
  if (hl.strengths.length + hl.leaks.length > 0) {
    line('## Highlights (groups of 10+ trades)');
    for (const h of [...hl.strengths, ...hl.leaks]) line(`- ${h.label}: ${h.name} · ${h.detail}`);
    line();
  }

  // ---------- process ----------
  const proc = processSummary(rows, unit);
  if (proc.rated > 0) {
    line('## Process (did I follow my playbook?)');
    line(
      'A reviewed trade "followed" its playbook when it has one and every item of its checklist is ticked; otherwise it did not. Unreviewed trades, and playbooks without a checklist, are not rated.',
    );
    line(`- Process rate: ${pct(proc.rate)} (${proc.followed.trades} of ${proc.rated} rated trades followed; ${proc.unrated} closed trades not rated)`);
    line(`- Expectancy when followed ${amt(proc.followed.expectancy)}, when not followed ${amt(proc.broken.expectancy)}`);
    for (const q of QUADRANTS) {
      const c = proc.cells[q.id];
      line(`- ${q.label}: ${c.trades} trades, net ${amt(c.net)}, average ${amt(c.expectancy)}`);
    }
    const skipped = skippedItems(rows, unit, data.playbookById).slice(0, 8);
    if (skipped.length) {
      line('- Most skipped checklist items (skipped on / rated trades that had it; net P&L of those trades):');
      for (const i of skipped) line(`  - ${i.label}: ${i.stats.trades}/${i.applicable}; net ${amt(i.stats.net)}`);
    }
    const perPlaybook = processByPlaybook(rows, unit);
    if (perPlaybook.length) {
      line('- Per playbook (rated trades; followed rate; expectancy followed / not followed):');
      for (const p of perPlaybook) {
        const ps = p.summary;
        line(`  - ${data.playbookById.get(p.playbookId)?.name ?? '?'}: ${ps.rated}; ${pct(ps.rate)}; ${amt(ps.followed.expectancy)} / ${amt(ps.broken.expectancy)}`);
      }
    }
    line();
  }

  // ---------- breakdowns ----------
  line('## Breakdowns');
  line('Per group: trades, win rate, net P&L, expectancy (net per trade). A trade with several tags counts under each.');
  line();
  const byNum = (a: Breakdown, b: Breakdown) => Number(a.key) - Number(b.key);
  const sections: { title: string; groups: Breakdown[]; label: (k: string) => string }[] = [
    {
      title: 'By playbook',
      groups: breakdown(closed, (r) => (r.playbookId ? [r.playbookId] : []), unit),
      label: (k) => (k === NONE_KEY ? 'No playbook' : (data.playbookById.get(k)?.name ?? '?')),
    },
    {
      title: 'By grade',
      groups: breakdown(closed, (r) => (r.gradeId ? [r.gradeId] : []), unit),
      label: (k) => (k === NONE_KEY ? 'No grade' : (data.gradeById.get(k)?.label ?? '?')),
    },
    {
      title: 'By tag (a trade has its own tags and its day’s tags)',
      groups: breakdown(closed, (r) => r.tagIds.filter((id) => data.tagById.has(id)), unit),
      label: (k) => (k === NONE_KEY ? 'No tag' : `${tagName(k) ?? '?'}${data.tagById.get(k)?.kind === 'day' ? ' (day tag)' : ''}`),
    },
    { title: 'By hour entered', groups: breakdown(closed, (r) => [String(entryHour(r, tz))], unit).sort(byNum), label: (k) => hourLabel(Number(k)) },
    { title: 'By weekday', groups: breakdown(closed, (r) => [String(weekdayOf(r))], unit).sort(byNum), label: (k) => WEEKDAYS[Number(k)] },
    { title: 'By direction', groups: breakdown(closed, (r) => [r.trade.direction], unit), label: (k) => (k === 'long' ? 'Long' : 'Short') },
    { title: 'By instrument', groups: breakdown(closed, (r) => [instrumentOf(r.trade.root)], unit), label: (k) => k },
    {
      title: 'By holding time',
      groups: breakdown(closed, (r) => [durationBucket(r)!], unit).sort(byNum),
      label: (k) => DURATION_BUCKETS[Number(k)].label,
    },
    {
      title: 'By position size (most contracts held)',
      groups: breakdown(closed, (r) => [String(r.trade.maxPosition)], unit).sort(byNum),
      label: (k) => `${k} contract${k === '1' ? '' : 's'}`,
    },
  ];
  for (const sec of sections) {
    // A breakdown with a single group says nothing (e.g. everything "No playbook").
    if (sec.groups.length < 2) continue;
    line(`### ${sec.title}`);
    line('| Group | Trades | Win rate | Net | Expectancy |');
    line('|---|---:|---:|---:|---:|');
    for (const g of sec.groups) {
      line(`| ${cell(sec.label(g.key))} | ${g.stats.trades} | ${pct(g.stats.winRate)} | ${amt(g.stats.net)} | ${amt(g.stats.expectancy)} |`);
    }
    line();
  }

  // ---------- days ----------
  const days = dailyResults(closed, unit, new Map([...dayByDate].map(([d, day]) => [d, day.tagIds])));
  const dollarsByDate = new Map(dailyResults(closed, 'dollars').map((d) => [d.date, d.net]));
  const ds = daySummary(days);
  const streak = dayStreaks(days);
  line('## Trading days');
  line(`- ${ds.days} trading days: ${ds.green} green, ${ds.red} red${ds.flat ? `, ${ds.flat} flat` : ''} (${pct(ds.greenRate)} green)`);
  line(`- Average day ${amt(ds.avgDay)} (green ${amt(ds.avgGreen)}, red ${amt(ds.avgRed)})`);
  if (ds.best && ds.worst) line(`- Best day ${ds.best.date} ${amt(ds.best.net)}; worst day ${ds.worst.date} ${amt(ds.worst.net)}`);
  line(
    `- Longest green streak ${streak.longestGreen.length} days; longest red streak ${streak.longestRed.length} days; now ${
      streak.current === 0 ? 'flat' : `${Math.abs(streak.current)} ${streak.current > 0 ? 'green' : 'red'} in a row`
    }`,
  );
  line();

  const recentDays = [...days].reverse().slice(0, options.maxDays);
  line(`### Recent days (newest first, ${recentDays.length} of ${days.length})`);
  line('Loss limit and profit target are in dollars, net of fees, set by me before the day.');
  line();
  line(`| Date | Weekday | Trades | Net | Net $ | Loss limit | Profit target | Limit result | Day tags |`);
  line('|---|---|---:|---:|---:|---:|---:|---|---|');
  for (const d of recentDays) {
    const day = dayByDate.get(d.date);
    const net$ = dollarsByDate.get(d.date) ?? 0;
    const limit = dayLimitStatus(net$, day?.lossLimit, day?.profitTarget);
    const tags = (day?.tagIds ?? []).map(tagName).filter(Boolean).join(', ');
    line(
      `| ${d.date} | ${WEEKDAYS[new Date(`${d.date}T12:00:00Z`).getUTCDay()].slice(0, 3)} | ${d.trades} | ${amt(d.net)} | ${formatMoney(net$)} | ${
        day?.lossLimit ? formatMoney(day.lossLimit) : ''
      } | ${day?.profitTarget ? formatMoney(day.profitTarget) : ''} | ${LIMIT_WORDS[limit.state]} | ${cell(tags)} |`,
    );
  }
  line();

  const daysListed = recentDays.length;
  if (options.includeNotes) {
    const withNotes = recentDays.filter((d) => dayByDate.get(d.date)?.notes.trim());
    if (withNotes.length) {
      line('### Day journal notes (newest first)');
      for (const d of withNotes) {
        line(`#### ${d.date} (${amt(d.net)})`);
        line(dayByDate.get(d.date)!.notes.trim());
        line();
      }
    }
  } else {
    line('(Journal notes left out of this export.)');
    line();
  }

  // ---------- trades ----------
  let tradesListed = 0;
  if (options.includeTrades) {
    const recent = [...closed].sort((a, b) => b.trade.entryTime.localeCompare(a.trade.entryTime)).slice(0, options.maxTrades);
    tradesListed = recent.length;
    line(`## Recent trades (newest first, ${recent.length} of ${closed.length})`);
    if (options.includeNotes) line(`Notes longer than ${TRADE_NOTE_MAX} characters are cut short (…).`);
    line();
    const head = ['Date', 'Entry', 'Held', 'Contract', 'Side', 'Max size', unit === 'points' ? 'P&L pts' : 'Net', 'Net $', 'R', 'Playbook', 'Process', 'Grade', 'Tags'];
    if (options.includeNotes) head.push('Notes');
    line(`| ${head.join(' | ')} |`);
    line(`|${head.map((h) => (['Max size', 'P&L pts', 'Net', 'Net $', 'R'].includes(h) ? '---:' : '---')).join('|')}|`);
    for (const r of recent) {
      const t = r.trade;
      const cols = [
        t.tradingDate,
        formatInZone(t.entryTime, tz, 'HH:mm'),
        formatDuration(t.durationSec) || '—',
        t.symbol,
        t.direction,
        String(t.maxPosition),
        amt(pnlIn(r, unit)),
        formatMoney(t.pnlNet),
        r.r === null ? '' : `${r.r.toFixed(2)}R`,
        r.playbookId ? (data.playbookById.get(r.playbookId)?.name ?? '') : '',
        r.process === 'followed' ? 'followed' : r.process === 'broken' ? `not followed${r.skippedItems.length ? ` (skipped: ${r.skippedItems.map((i) => i.label).join(', ')})` : ''}` : '',
        r.gradeId ? (data.gradeById.get(r.gradeId)?.label ?? '') : '',
        r.ownTagIds.map(tagName).filter(Boolean).join(', '), // the day's tags are listed with the day
      ];
      if (options.includeNotes) cols.push(trimNote(r.journal?.notes ?? ''));
      line(`| ${cols.map(cell).join(' | ')} |`);
    }
    line();
  }

  return { text: out.join('\n').trimEnd() + '\n', closedTrades: closed.length, tradesListed, days: days.length, daysListed };
}

const LIMIT_WORDS: Record<string, string> = {
  none: '',
  ok: 'within limits',
  nearLoss: 'near loss limit',
  lossHit: 'LOSS LIMIT HIT',
  targetHit: 'target reached',
};

/** Make text safe for one Markdown table cell. */
function cell(text: string): string {
  return text.replace(/\s*\n\s*/g, ' / ').replace(/\|/g, '\\|');
}

function trimNote(note: string): string {
  const one = note.trim();
  return one.length > TRADE_NOTE_MAX ? `${one.slice(0, TRADE_NOTE_MAX - 1).trimEnd()}…` : one;
}

/** The filter in words, e.g. "2026-12-01 to 2026-12-31 · NQ · long only · tags: fomo". Never names accounts. */
export function describeFilter(f: TradeFilter, data: JournalData): string {
  const parts: string[] = [];
  if (f.from || f.to) parts.push(`${f.from ?? 'start'} to ${f.to ?? 'today'}`);
  else parts.push('all dates');
  const accounts = data.accountFilter.length; // chosen in the top bar
  if (accounts) parts.push(`${accounts} selected account${accounts === 1 ? '' : 's'}`);
  if (f.last) parts.push(`last ${f.last} trades`);
  if (f.entryFrom || f.entryTo) parts.push(`entered ${f.entryFrom ? `from ${f.entryFrom} ` : ''}${f.entryTo ? `before ${f.entryTo}` : ''}`.trim());
  if (f.instruments.length) parts.push(f.instruments.join(', '));
  if (f.direction) parts.push(`${f.direction} only`);
  if (f.outcome) parts.push(f.outcome === 'win' ? 'winners only' : 'losers only');
  if (f.review) parts.push(f.review === 'reviewed' ? 'reviewed only' : 'not reviewed only');
  if (f.process) parts.push({ followed: 'followed playbook only', broken: 'did not follow playbook only', unrated: 'process not rated only' }[f.process]);
  const names = (ids: string[], name: (id: string) => string | null | undefined) => ids.map((id) => name(id) ?? '?').join(', ');
  if (f.playbookIds.length) parts.push(`playbooks: ${names(f.playbookIds, (id) => data.playbookById.get(id)?.name)}`);
  if (f.gradeIds.length) parts.push(`grades: ${names(f.gradeIds, (id) => data.gradeById.get(id)?.label)}`);
  if (f.levelNameIds.length) parts.push(`levels: ${names(f.levelNameIds, (id) => data.levelNameById.get(id)?.name)}`);
  if (f.tagIds.length) {
    const tag = (id: string) => {
      const t = data.tagById.get(id);
      return t ? tagLabel(t, data.categoryById) : null;
    };
    parts.push(`tags (${f.tagMode === 'all' ? 'all of' : 'any of'}): ${names(f.tagIds, tag)}`);
  }
  return parts.join(' · ');
}

/** Rough token count (about 4 characters per token for English and numbers). */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);

