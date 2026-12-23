import { describe, expect, it } from 'vitest';
import { EMPTY_DAY } from '../../db/days';
import { EMPTY_JOURNAL } from '../../db/journal';
import { EMPTY_FILTER } from '../../domain/filters';
import { buildTradeRows } from '../../domain/tradeRows';
import type { Day, Playbook, Tag, Trade, TradeJournal } from '../../domain/types';
import type { JournalData } from '../hooks';
import { buildCoachPacket, COACH_INSTRUCTIONS, DEFAULT_COACH_OPTIONS, describeFilter, type CoachInput } from './coachPacket';

const base = { createdAt: '', updatedAt: '', deleted: false };

function trade(i: number, date: string, pnl: number, over: Partial<Trade> = {}): Trade {
  const t = `${date}T15:${String(i).padStart(2, '0')}:00.000Z`;
  return {
    ...base,
    id: `t${i}`,
    key: `t${i}`,
    account: 'SECRET-ACCOUNT-123',
    symbol: 'MNQZ6',
    root: 'MNQ',
    direction: i % 2 ? 'long' : 'short',
    status: 'closed',
    entryTime: t,
    exitTime: t,
    tradingDate: date,
    avgEntry: 100,
    avgExit: 100,
    totalQty: 1,
    maxPosition: 1,
    fillCount: 2,
    durationSec: 90,
    pnlPoints: pnl / 2,
    pnlGross: pnl,
    fees: 0,
    pnlNet: pnl,
    feesEstimated: false,
    allocations: [],
    ...over,
  } as Trade;
}

const journal = (id: string, over: Partial<TradeJournal>): TradeJournal => ({ ...base, id, ...EMPTY_JOURNAL, ...over });

const playbooks: Playbook[] = [{ ...base, id: 's1', name: 'Breakout', archived: false } as Playbook];
const tags: Tag[] = [{ ...base, id: 'fomo', name: 'fomo', color: '#f00', categoryId: null } as Tag];

// 12 trades over 3 days: 12/01 green, 12/02 red (hits a $100 loss limit), 12/03 green.
const trades = [
  ...[40, -20, 30, 10].map((p, i) => trade(i, '2026-12-01', p)),
  ...[-50, -40, -30, 10].map((p, i) => trade(10 + i, '2026-12-02', p)),
  ...[20, 20, -10, 30].map((p, i) => trade(20 + i, '2026-12-03', p)),
];
const longNote = 'x'.repeat(400);
const journals = [
  journal('t0', { playbookId: 's1', notes: 'Clean | break\nheld well' }),
  journal('t10', { tagIds: ['fomo'], notes: longNote }),
];
const rows = buildTradeRows(trades, journals, new Map([['MNQ', 2]]));

const data = {
  rows,
  allRows: rows,
  accounts: ['DEMO1'],
  accountFilter: [],
  playbooks,
  tags,
  grades: [],
  tagCategories: [],
  levelNames: [],
  specs: [],
  playbookById: new Map(playbooks.map((s) => [s.id, s])),
  gradeById: new Map(),
  tagById: new Map(tags.map((t) => [t.id, t])),
  categoryById: new Map(),
  levelNameById: new Map(),
} as unknown as JournalData;

const day2: Day = { ...base, id: 'd2', date: '2026-12-02', ...EMPTY_DAY, tagIds: ['fomo'], notes: 'Revenge traded after the first loss.', lossLimit: 100, profitTarget: 200 };

const input = (over: Partial<CoachInput> = {}): CoachInput => ({
  data,
  rows,
  filter: EMPTY_FILTER,
  unit: 'dollars',
  tz: 'America/Chicago',
  dayByDate: new Map([['2026-12-02', day2]]),
  today: '2026-12-17',
  options: DEFAULT_COACH_OPTIONS,
  ...over,
});

describe('buildCoachPacket', () => {
  const p = buildCoachPacket(input());

  it('starts with the coaching instructions and counts what it includes', () => {
    expect(p.text.startsWith('# Trading journal export for coaching')).toBe(true);
    expect(p.text).toContain(COACH_INSTRUCTIONS);
    expect(p).toMatchObject({ closedTrades: 12, tradesListed: 12, days: 3, daysListed: 3 });
  });

  it('puts a custom prompt in place of the default instructions', () => {
    const custom = buildCoachPacket(input({ prompt: '  What are my best playbooks?  ' }));
    expect(custom.text).toContain('# Trading journal export for coaching\n\nWhat are my best playbooks?\n\n---');
    expect(custom.text).not.toContain(COACH_INSTRUCTIONS);
    expect(custom.text).toContain('### By playbook');
  });

  it('never includes the account', () => {
    expect(p.text).not.toContain('SECRET-ACCOUNT-123');
  });

  it('has the summary, scorecard, breakdowns and the day against its limits', () => {
    expect(p.text).toContain('- Net P&L: $10.00');
    expect(p.text).toContain('## Trader scorecard (in R)');
    expect(p.text).toContain('### By playbook');
    expect(p.text).toMatch(/\| 2026-12-02 \| Wed \| 4 \| -\$110\.00 \| -\$110\.00 \| \$100\.00 \| \$200\.00 \| LOSS LIMIT HIT \| fomo \|/);
    expect(p.text).toContain('Revenge traded after the first loss.');
  });

  it('keeps table cells intact and cuts long trade notes', () => {
    expect(p.text).toContain('Clean \\| break / held well');
    expect(p.text).toContain(`${'x'.repeat(299)}…`);
    expect(p.text).not.toContain('x'.repeat(301));
  });

  it('leaves out notes and the trade list on request', () => {
    const q = buildCoachPacket(input({ options: { ...DEFAULT_COACH_OPTIONS, includeNotes: false, includeTrades: false } }));
    expect(q.text).not.toContain('Revenge traded');
    expect(q.text).not.toContain('held well');
    expect(q.text).not.toContain('## Recent trades');
    expect(q.text).toContain('(Journal notes left out of this export.)');
    expect(q.tradesListed).toBe(0);
  });

  it('limits the trades and days listed', () => {
    const q = buildCoachPacket(input({ options: { ...DEFAULT_COACH_OPTIONS, maxTrades: 5, maxDays: 1 } }));
    expect(q).toMatchObject({ tradesListed: 5, daysListed: 1 });
    expect(q.text).toContain('## Recent trades (newest first, 5 of 12)');
  });

  it('says so when nothing matches', () => {
    const q = buildCoachPacket(input({ rows: [] }));
    expect(q.closedTrades).toBe(0);
    expect(q.text).toContain('No closed trades match this selection.');
  });
});

describe('describeFilter', () => {
  it('describes the filter in words without naming accounts', () => {
    const text = describeFilter(
      { ...EMPTY_FILTER, from: '2026-12-01', instruments: ['NQ'], direction: 'long', tagIds: ['fomo'] },
      { ...data, accountFilter: ['SECRET'] },
    );
    expect(text).toBe('2026-12-01 to today · 1 selected account · NQ · long only · tags (any of): fomo');
  });
});
