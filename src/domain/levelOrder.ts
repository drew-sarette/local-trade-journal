/** Level names in display order: by group (groups by name, ungrouped last), then by name. Pure. */
import type { LevelGroup, LevelName } from './types';

export function levelsByGroup(levels: LevelName[], groups: LevelGroup[]): { level: LevelName; group: LevelGroup | null }[] {
  const groupById = new Map(groups.filter((g) => !g.deleted).map((g) => [g.id, g]));
  const groupOf = (l: LevelName) => (l.groupId ? (groupById.get(l.groupId) ?? null) : null);
  return levels
    .map((level) => ({ level, group: groupOf(level) }))
    .sort((a, b) => {
      if (!a.group !== !b.group) return a.group ? -1 : 1;
      return (a.group?.name ?? '').localeCompare(b.group?.name ?? '') || a.level.name.localeCompare(b.level.name);
    });
}
