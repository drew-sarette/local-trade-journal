import { describe, expect, it } from 'vitest';
import { seedIdFor } from './ids';
import { addLevelGroups, DEFAULT_LEVEL_GROUPS, defaultLevelNames, UNGROUPED_LEVEL_COLOR } from './levelGroups';
import { levelsByGroup } from './levelOrder';
import type { LevelGroup, LevelName } from './types';

const T = '2000-01-01T00:00:00.000Z';

describe('starter level groups', () => {
  it('puts every starter level in its group, in the group color', () => {
    const pdh = defaultLevelNames(T).find((l) => l.name === 'pdH')!;
    const prior = DEFAULT_LEVEL_GROUPS.find((g) => g.name === 'Prior day')!;
    expect(pdh).toMatchObject({ groupId: seedIdFor('levelGroups', 'Prior day'), color: prior.color, archived: false });
  });

  it('a starter level without a group has its own color', () =>
    expect(defaultLevelNames(T).find((l) => l.name === 'CLVN')).toMatchObject({ groupId: null, color: '#b12ab8' }));

  it('every starter level name is used once', () => {
    const names = defaultLevelNames(T).map((l) => l.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('addLevelGroups (older data)', () => {
  const base = { createdAt: 'c', updatedAt: 'u', deleted: false, archived: false };
  const old = [
    { ...base, id: 'g', name: 'GVWAP' }, // a starter name in another case
    { ...base, id: 'v', name: 'VWAP' }, // not a starter name
    { ...base, id: 'mine', name: 'poc' },
    { ...base, id: 'own', name: 'Round number' },
  ];
  const { levelNames, levelGroups } = addLevelGroups(old, T);
  const byName = (n: string) => levelNames.find((l) => l.name === n)!;

  it('sorts starter names into their groups, others ungrouped', () => {
    expect(byName('GVWAP')).toMatchObject({ groupId: seedIdFor('levelGroups', 'Globex VWAP'), color: '#16803c' });
    expect(byName('VWAP')).toMatchObject({ groupId: null, color: UNGROUPED_LEVEL_COLOR });
    expect(byName('poc')).toMatchObject({ groupId: seedIdFor('levelGroups', 'Volume profile') });
    expect(byName('Round number')).toMatchObject({ groupId: null, color: UNGROUPED_LEVEL_COLOR });
    expect(levelGroups).toHaveLength(DEFAULT_LEVEL_GROUPS.length);
  });

  it('adds the starter levels it lacks, without duplicating any', () => {
    expect(byName('IBH')).toBeDefined();
    expect(levelNames.filter((l) => String(l.name).toLowerCase() === 'poc')).toHaveLength(1);
    expect(levelNames).toHaveLength(defaultLevelNames(T).length + 2); // + "VWAP" and "Round number"
  });

  it('leaves already-sorted data alone', () => expect(addLevelGroups(levelNames, T).levelNames).toEqual(levelNames));
});

describe('levelsByGroup', () => {
  const level = (name: string, groupId: string | null) => ({ id: name, name, groupId }) as LevelName;
  const groups = [{ id: 'b', name: 'B' }, { id: 'a', name: 'A' }] as LevelGroup[];
  it('orders by group name, ungrouped last, then by level name', () =>
    expect(levelsByGroup([level('z', null), level('y', 'b'), level('x', 'a'), level('w', 'a')], groups).map((x) => x.level.name)).toEqual(['w', 'x', 'y', 'z']));
});
