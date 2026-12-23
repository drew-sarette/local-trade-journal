import Papa from 'papaparse';
import { describe, expect, it } from 'vitest';
import { EMPTY_JOURNAL } from '../db/journal';
import { buildTradeRows, withDayTags } from '../domain/tradeRows';
import type { Playbook, Tag, Trade, TradeJournal } from '../domain/types';
import type { JournalData } from './hooks';
import { tradesCsv } from './tradesCsv';

const base = { createdAt: '', updatedAt: '', deleted: false };
const trade = (over: Partial<Trade>): Trade =>
  ({
    ...base,
    id: 't1',
    key: 't1',
    account: 'LIVE-1',
    symbol: 'MNQZ6',
    root: 'MNQ',
    direction: 'long',
    status: 'closed',
    entryTime: '2026-12-10T15:31:05.000Z',
    exitTime: '2026-12-10T15:40:00.000Z',
    tradingDate: '2026-12-10',
    avgEntry: 21000,
    avgExit: 21010,
    totalQty: 2,
    maxPosition: 2,
    fillCount: 2,
    durationSec: 535,
    pnlPoints: 10,
    pnlGross: 40,
    fees: 2.5,
    pnlNet: 37.5,
    feesEstimated: false,
    allocations: [],
    ...over,
  }) as Trade;

const playbooks = [{ ...base, id: 'p1', name: 'Breakout', archived: false, checklist: [] }] as unknown as Playbook[];
const tags = [
  { ...base, id: 'fomo', name: 'fomo', kind: 'trade', color: '#f00', categoryId: null },
  { ...base, id: 'tired', name: 'tired', kind: 'day', color: '#00f', categoryId: null },
] as Tag[];
const journals: TradeJournal[] = [
  { ...base, id: 't1', ...EMPTY_JOURNAL, playbookId: 'p1', tagIds: ['fomo'], stopPrice: 20990, notes: '=1+1, "quoted"\nsecond line', reviewedAt: '2026-12-10T20:00:00.000Z' },
];
const rows = withDayTags(buildTradeRows([trade({}), trade({ id: 't2', key: 't2', status: 'open', exitTime: null, avgExit: null, pnlPoints: null, pnlGross: null, pnlNet: null })], journals, new Map([['MNQ', 2]]), new Map(playbooks.map((p) => [p.id, p]))), new Map([['2026-12-10', ['tired']]]));
const data = {
  rows,
  playbookById: new Map(playbooks.map((p) => [p.id, p])),
  gradeById: new Map(),
  tagById: new Map(tags.map((t) => [t.id, t])),
  categoryById: new Map(),
  levelNameById: new Map(),
} as unknown as JournalData;

const parse = (csv: string) => Papa.parse<Record<string, string>>(csv.replace(/^\uFEFF/, ''), { header: true, skipEmptyLines: true }).data;

describe('tradesCsv', () => {
  const csv = tradesCsv(rows, data, 'America/Chicago');
  const [closed, open] = parse(csv);

  it('starts with a byte-order mark so Excel reads it as UTF-8', () => expect(csv.startsWith('\uFEFF')).toBe(true));

  it('has one row per trade, in the given order, with times in the display timezone', () => {
    expect(parse(csv)).toHaveLength(2);
    expect(closed['Account']).toBe('LIVE-1');
    expect(closed['Entry time (America/Chicago)']).toBe('2026-12-10 09:31:05');
    expect(closed['Net P&L ($)']).toBe('37.5');
    expect(closed['P&L (points per contract)']).toBe('10');
    expect(closed['R']).toBe('0.94'); // 37.5 / (10 pts × $2 × 2)
    expect(closed['Playbook']).toBe('Breakout');
    expect(closed['Tags']).toBe('fomo');
    expect(closed['Day tags']).toBe('tired'); // inherited from the day, in a column of their own
    expect(closed['Reviewed']).toBe('yes');
  });

  it('keeps notes intact, but never as a spreadsheet formula', () => {
    expect(closed['Notes']).toBe('\'=1+1, "quoted"\nsecond line');
  });

  it('leaves the cells of an open trade blank', () => {
    expect(open['Status']).toBe('open');
    expect(open['Exit time (America/Chicago)']).toBe('');
    expect(open['Net P&L ($)']).toBe('');
    expect(open['Reviewed']).toBe('no');
  });
});
