import { describe, expect, it } from 'vitest';
import { dedupeNamedLists, retireArchived, withChanges } from './namedLists';

const T = '2000-01-01T00:00:00.000Z';

describe('retireArchived (older data)', () => {
  it('archived items become deleted, and no item keeps the archived flag', () => {
    const out = retireArchived(
      [
        { id: 'a', name: 'Old', archived: true, deleted: false, updatedAt: 'u' },
        { id: 'b', name: 'Kept', archived: false, deleted: false, updatedAt: 'u' },
        { id: 'c', name: 'New', deleted: false, updatedAt: 'u' },
      ],
      T,
    );
    expect(out).toEqual([
      { id: 'a', name: 'Old', deleted: true, updatedAt: T },
      { id: 'b', name: 'Kept', deleted: false, updatedAt: 'u' },
      { id: 'c', name: 'New', deleted: false, updatedAt: 'u' },
    ]);
  });
});

describe('dedupeNamedLists', () => {
  const item = (id: string, name: string, createdAt: string, deleted = false) => ({ id, name, createdAt, updatedAt: createdAt, deleted });

  it('keeps the first created of each name (any case) and moves what points to the others', () => {
    const tables = {
      levelNames: [item('new', 'poc', '2026-02-01'), item('old', 'POC', '2026-01-01'), item('gone', 'POC', '2025-01-01', true), item('x', 'VAH', '2026-01-01')],
      playbooks: [item('p1', 'ORB', '2026-01-01'), item('p2', 'orb ', '2026-03-01')],
      expenseCategories: [item('c1', 'Data', '2026-01-01'), item('c2', 'DATA', '2026-01-02')],
      tradeJournals: [
        { id: 't1', levelNameIds: ['new', 'x'], playbookId: 'p2', updatedAt: 'u' },
        { id: 't2', levelNameIds: ['old', 'new'], playbookId: null, updatedAt: 'u' },
        { id: 't3', levelNameIds: ['gone'], playbookId: 'p1', updatedAt: 'u' },
      ],
      expenses: [{ id: 'e', categoryId: 'c2', updatedAt: 'u' }],
    };
    const out = dedupeNamedLists(tables, T);
    expect(out.levelNames).toEqual([{ ...tables.levelNames[0], deleted: true, updatedAt: T }]);
    expect(out.playbooks).toEqual([{ ...tables.playbooks[1], deleted: true, updatedAt: T }]);
    expect(out.expenseCategories?.map((c) => c.id)).toEqual(['c2']);
    // t1 changed for both its level and its playbook; t3 (a deleted level, the kept playbook) didn't change.
    expect(out.tradeJournals).toEqual([
      { id: 't1', levelNameIds: ['old', 'x'], playbookId: 'p1', updatedAt: T },
      { id: 't2', levelNameIds: ['old'], playbookId: null, updatedAt: T },
    ]);
    expect(out.expenses).toEqual([{ id: 'e', categoryId: 'c1', updatedAt: T }]);
  });

  it('tags are duplicates only with the same kind, category and name; grades by label', () => {
    const tag = (id: string, name: string, kind: string, categoryId: string | null, createdAt: string) => ({ ...item(id, name, createdAt), kind, categoryId });
    const tables = {
      tags: [
        tag('t1', 'FOMO', 'trade', 'emo', '1'),
        tag('t2', 'fomo', 'trade', 'emo', '2'), // duplicate of t1
        tag('t3', 'FOMO', 'day', 'emo', '3'), // a day tag: not a duplicate
        tag('t4', 'FOMO', 'trade', null, '4'), // no category: not a duplicate
      ],
      grades: [
        { ...item('g1', '', '1'), label: 'A' },
        { ...item('g2', '', '2'), label: 'a' },
      ],
      tradeJournals: [{ id: 'j', tagIds: ['t2', 't4'], gradeId: 'g2', levelNameIds: [], playbookId: null, updatedAt: 'u' }],
      days: [{ id: 'd', tagIds: ['t2', 't1'], updatedAt: 'u' }],
    };
    const out = dedupeNamedLists(tables, T);
    expect(out.tags?.map((t) => t.id)).toEqual(['t2']);
    expect(out.grades?.map((g) => g.id)).toEqual(['g2']);
    expect(out.tradeJournals).toEqual([{ ...tables.tradeJournals[0], tagIds: ['t1', 't4'], gradeId: 'g1', updatedAt: T }]);
    expect(out.days).toEqual([{ id: 'd', tagIds: ['t1'], updatedAt: T }]);
  });

  it('changes nothing without duplicates (a deleted item may share a name)', () =>
    expect(dedupeNamedLists({ levelNames: [item('a', 'POC', '1'), item('b', 'poc', '2', true)] }, T)).toEqual({}));

  it('withChanges puts changed rows in place', () =>
    expect(withChanges([{ id: 'a', v: 1 }, { id: 'b', v: 1 }], [{ id: 'b', v: 2 }])).toEqual([{ id: 'a', v: 1 }, { id: 'b', v: 2 }]));
});
