import { describe, expect, it } from 'vitest';
import { judgeProcess, NO_PLAYBOOK_KEY, processByPlaybook, processByWeek, processSummary, skippedItems } from './process';
import type { TradeRow } from './tradeRows';
import type { ChecklistItem, Playbook, TradeJournal } from './types';

const a: ChecklistItem = { id: 'a', label: 'Waited for the retest' };
const b: ChecklistItem = { id: 'b', label: 'Stop under the range' };
const orb = { id: 'orb', name: 'ORB', archived: false, checklist: [a, b] } as Playbook;
const empty = { id: 'empty', name: 'No checklist', archived: false, checklist: [] } as unknown as Playbook;
const playbooks = new Map([orb, empty].map((p) => [p.id, p]));

const journal = (extra: Partial<TradeJournal> = {}) =>
  ({ id: 't', playbookId: 'orb', reviewedAt: '2026-12-01T00:00:00Z', checklist: [a, b], ...extra }) as TradeJournal;

describe('judgeProcess', () => {
  it('followed: reviewed, with a playbook and every item ticked', () => {
    expect(judgeProcess(journal(), orb)).toEqual({ process: 'followed', skipped: [] });
  });
  it('broken: an item not ticked, or no playbook', () => {
    expect(judgeProcess(journal({ checklist: [a] }), orb)).toEqual({ process: 'broken', skipped: [b] });
    expect(judgeProcess(journal({ playbookId: null }), undefined)).toEqual({ process: 'broken', skipped: [] });
  });
  it('not rated: not reviewed, or a playbook without a checklist', () => {
    expect(judgeProcess(journal({ reviewedAt: null }), orb).process).toBeNull();
    expect(judgeProcess(null, undefined).process).toBeNull();
    expect(judgeProcess(journal({ playbookId: 'empty', checklist: [] }), empty).process).toBeNull();
  });
  it('judges against the snapshot, so items added to the playbook later do not count', () => {
    const c: ChecklistItem = { id: 'c', label: 'Added later' };
    const grown = { ...orb, checklist: [a, b, c] };
    expect(judgeProcess(journal({ checklistSnapshot: [a, b] }), grown).process).toBe('followed');
    // Without a snapshot, the playbook's checklist as it is now is used.
    expect(judgeProcess(journal(), grown)).toEqual({ process: 'broken', skipped: [c] });
  });
});

/** A closed trade with this net P&L, judged like the real rows are. */
const row = (pnl: number, j: Partial<TradeJournal> | null, date = '2026-12-01'): TradeRow => {
  const jr = j === null ? null : journal(j);
  const judged = judgeProcess(jr, jr?.playbookId ? playbooks.get(jr.playbookId) : undefined);
  return {
    trade: { pnlNet: pnl, pnlPoints: pnl, fees: 0, status: 'closed', tradingDate: date },
    journal: jr,
    playbookId: jr?.playbookId ?? null,
    r: null,
    tagIds: [],
    process: judged.process,
    skippedItems: judged.skipped,
  } as unknown as TradeRow;
};

const rows = [
  row(100, {}), // good win
  row(-40, {}), // good loss
  row(60, { checklist: [a] }), // bad win (skipped b)
  row(-80, { checklist: [a] }), // bad loss (skipped b)
  row(-30, { checklist: [] }), // bad loss (skipped a and b)
  row(-20, { playbookId: null, checklist: [] }), // bad loss (no playbook)
  row(50, { reviewedAt: null }), // not rated
];

describe('processSummary', () => {
  const s = processSummary(rows, 'dollars');
  it('counts rated and unrated trades and the process rate', () => {
    expect(s).toMatchObject({ rated: 6, unrated: 1 });
    expect(s.rate).toBeCloseTo(2 / 6);
  });
  it('fills the four boxes', () => {
    expect(s.cells.goodWin).toMatchObject({ trades: 1, net: 100 });
    expect(s.cells.goodLoss).toMatchObject({ trades: 1, net: -40 });
    expect(s.cells.badWin).toMatchObject({ trades: 1, net: 60 });
    expect(s.cells.badLoss).toMatchObject({ trades: 3, net: -130 });
  });
  it('compares expectancy when followed and not', () => {
    expect(s.followed.expectancy).toBe(30);
    expect(s.broken.expectancy).toBe(-17.5);
  });
});

describe('skippedItems', () => {
  it('ranks items by how often they were skipped, with the P&L of those trades', () => {
    const items = skippedItems(rows, 'dollars', playbooks);
    expect(items.map((i) => [i.id, i.stats.trades, i.applicable, i.stats.net])).toEqual([
      ['b', 3, 5, -50],
      ['a', 1, 5, -30],
      [NO_PLAYBOOK_KEY, 1, 6, -20],
    ]);
  });
});

describe('processByPlaybook', () => {
  it('summarizes each playbook with rated trades', () => {
    const [p] = processByPlaybook(rows, 'dollars');
    expect(p.playbookId).toBe('orb');
    expect(p.summary).toMatchObject({ rated: 5, unrated: 1 });
  });
});

describe('processByWeek', () => {
  it('gives the process rate per week, oldest first', () => {
    const weeks = processByWeek([row(10, {}, '2026-12-08'), row(10, { checklist: [] }, '2026-12-09'), row(10, {}, '2026-12-01')]);
    expect(weeks).toEqual([
      { start: '2026-11-29', rated: 1, followed: 1, rate: 1 },
      { start: '2026-12-06', rated: 2, followed: 1, rate: 0.5 },
    ]);
  });
});
