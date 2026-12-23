/**
 * Level groups: families of key levels with one color ("Prior day": PDH, PDL, PDC in gray).
 * The starter groups and levels, and sorting older data's levels into them (database
 * version 7, and older backups and sync files). Pure and deterministic, so every device
 * seeds and sorts the same way.
 */
import { newBase, seedIdFor } from './ids';
import type { LevelGroup, LevelName } from './types';

/** The color of a level without a group. */
export const UNGROUPED_LEVEL_COLOR = '#94a3b8';

/** The starter groups, their colors and their levels. */
export const DEFAULT_LEVEL_GROUPS: { name: string; color: string; levels: string[] }[] = [
  { name: 'Initial balance', color: '#c4322b', levels: ['IBH', 'IBL', 'IBM', 'IB1.5', 'IB-1.5', 'IB2', 'IB-2'] },
  { name: 'Globex VWAP', color: '#16803c', levels: ['gVWAP', 'gUB', 'gLB'] },
  { name: 'RTH VWAP', color: '#000000', levels: ['rthVWAP', 'rthUB', 'rthLB'] },
  { name: 'Weekly VWAP', color: '#7c3aed', levels: ['wVWAP', 'wUB', 'wLB'] },
  { name: 'Prior day', color: '#64748b', levels: ['pdH', 'pdL', 'pdPOC', 'pdVAH', 'pdVAL'] },
  { name: 'Volume profile', color: '#2f6fde', levels: ['POC', 'VAH', 'VAL'] },
  { name: 'Overnight', color: '#b7791f', levels: ['onH', 'onL'] },
  { name: 'GEX', color: '#7c3aed', levels: ['P1', 'C1'] },
];

/** Starter levels without a group, each with its own color. */
export const DEFAULT_UNGROUPED_LEVELS: { name: string; color: string }[] = [{ name: 'CLVN', color: '#b12ab8' }];

const groupIdFor = (name: string) => seedIdFor('levelGroups', name);
const levelIdFor = (name: string) => seedIdFor('levelNames', name);

/** The starter groups as records (fixed ids, and `time` as their timestamps). */
export function defaultLevelGroups(time: string): LevelGroup[] {
  return DEFAULT_LEVEL_GROUPS.map((g) => ({ ...newBase(groupIdFor(g.name), time), name: g.name, color: g.color }));
}

/** The starter levels as records, each in its group (or ungrouped, in its own color). */
export function defaultLevelNames(time: string): LevelName[] {
  const level = (name: string, groupId: string | null, color: string): LevelName => ({ ...newBase(levelIdFor(name), time), name, archived: false, groupId, color });
  return [
    ...DEFAULT_LEVEL_GROUPS.flatMap((g) => g.levels.map((name) => level(name, groupIdFor(g.name), g.color))),
    ...DEFAULT_UNGROUPED_LEVELS.map((l) => level(l.name, null, l.color)),
  ];
}

type Row = Record<string, unknown>;

/**
 * Older data's level names, with a group and a color: a starter level (by name, any case)
 * goes in its starter group, any other is ungrouped. Starter levels it doesn't have are
 * added. Returns the level names and the starter groups.
 */
export function addLevelGroups(levelNames: Row[], time: string): { levelNames: Row[]; levelGroups: LevelGroup[] } {
  const starterByName = new Map(defaultLevelNames(time).map((l) => [l.name.toLowerCase(), l]));
  // Starter names it already has (any case), so they aren't added twice.
  const seen = new Set(levelNames.filter((l) => !l.deleted).map((l) => String(l.name).toLowerCase()));
  const out = levelNames.map((l) => {
    if (typeof l.color === 'string') return l; // already sorted
    const starter = starterByName.get(String(l.name).toLowerCase());
    return { ...l, groupId: starter?.groupId ?? null, color: starter?.color ?? UNGROUPED_LEVEL_COLOR };
  });
  const added = [...starterByName.values()].filter((l) => !seen.has(l.name.toLowerCase()) && !levelNames.some((x) => x.id === l.id));
  return { levelNames: [...out, ...(added as unknown as Row[])], levelGroups: defaultLevelGroups(time) };
}
