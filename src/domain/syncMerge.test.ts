import { describe, expect, it } from 'vitest';
import { mergeSnapshots, type SyncRow } from './syncMerge';

const row = (id: string, updatedAt: string, extra: Record<string, unknown> = {}): SyncRow => ({ id, updatedAt, ...extra });
const T1 = '2026-12-01T10:00:00.000Z';
const T2 = '2026-12-02T10:00:00.000Z';

describe('mergeSnapshots', () => {
  it('keeps one-sided rows and reports what moves where', () => {
    const r = mergeSnapshots({ tags: [row('a', T1)] }, { tags: [row('b', T1)] }, ['tags']);
    expect(r.merged.tags.map((x) => x.id).sort()).toEqual(['a', 'b']);
    expect(r.toLocal.tags.map((x) => x.id)).toEqual(['b']);
    expect(r.remoteNeedsUpdate).toBe(true);
  });

  it('the later updatedAt wins, in either direction', () => {
    const local = { tags: [row('a', T2, { name: 'new' }), row('b', T1, { name: 'old' })] };
    const remote = { tags: [row('a', T1, { name: 'old' }), row('b', T2, { name: 'new' })] };
    const r = mergeSnapshots(local, remote, ['tags']);
    expect(r.merged.tags.map((x) => x.name)).toEqual(['new', 'new']);
    expect(r.toLocal.tags).toEqual([row('b', T2, { name: 'new' })]);
    expect(r.remoteNeedsUpdate).toBe(true);
  });

  it('soft deletes travel like any other change', () => {
    const r = mergeSnapshots({ tags: [row('a', T1, { deleted: false })] }, { tags: [row('a', T2, { deleted: true })] }, ['tags']);
    expect(r.toLocal.tags[0].deleted).toBe(true);
    expect(r.remoteNeedsUpdate).toBe(false);
  });

  it('identical copies need nothing', () => {
    const same = { tags: [row('a', T1, { name: 'x' })] };
    const r = mergeSnapshots(same, structuredClone(same), ['tags', 'days']);
    expect(r.toLocal).toEqual({});
    expect(r.remoteNeedsUpdate).toBe(false);
    expect(r.merged.days).toEqual([]);
  });

  it('breaks updatedAt ties the same way on both devices', () => {
    const a = row('a', T1, { name: 'A' });
    const b = row('a', T1, { name: 'B' });
    const one = mergeSnapshots({ t: [a] }, { t: [b] }, ['t']).merged.t[0];
    const two = mergeSnapshots({ t: [b] }, { t: [a] }, ['t']).merged.t[0];
    expect(one).toEqual(two);
  });

  it('ignores tables not listed', () => {
    const r = mergeSnapshots({ trades: [row('a', T1)] }, {}, ['tags']);
    expect(r.merged).toEqual({ tags: [] });
    expect(r.remoteNeedsUpdate).toBe(false);
  });
});
