/**
 * The key levels a trade was taken at (names only, e.g. "PDH", "VWAP"). Picked chips, in
 * their level's color, with ✕ to remove, and a dropdown (by group) to add one, or a new level name.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { createNamed } from '../../db/lists';
import { db } from '../../db/schema';
import { levelsByGroup } from '../../domain/levelOrder';
import QuickAddSelect from './QuickAddSelect';
import { ColorChip } from './TagChip';

interface Props {
  value: string[];
  onChange: (levelNameIds: string[]) => void;
}

export default function LevelPicker({ value, onChange }: Props) {
  const data = useLiveQuery(async () => {
    const [levels, groups] = await Promise.all([db.levelNames.toArray(), db.levelGroups.toArray()]);
    return { levels: levels.filter((n) => !n.deleted), groups };
  }, []);
  if (!data) return null;
  const byId = new Map(data.levels.map((l) => [l.id, l]));
  const chosen = new Set(value);
  // Archived names stay on trades that have them, but aren't offered for new ones.
  const pickable = levelsByGroup(
    data.levels.filter((n) => !n.archived && !chosen.has(n.id)),
    data.groups,
  );

  return (
    <div className="level-list">
      {value.map((id) => {
        const level = byId.get(id);
        const name = level?.name ?? '?';
        return (
          <span key={id} className="taginput-chip">
            <ColorChip color={level?.color ?? '#94a3b8'}>{name}</ColorChip>
            <button type="button" className="link" title={`Remove ${name}`} onClick={() => onChange(value.filter((x) => x !== id))}>
              ✕
            </button>
          </span>
        );
      })}
      <QuickAddSelect
        options={pickable.map(({ level, group }) => ({ value: level.id, label: level.name, group: group?.name ?? 'No group' }))}
        value={null}
        onChange={(id) => id && !chosen.has(id) && onChange([...value, id])}
        onCreate={(name) => createNamed(db, 'levelNames', name)}
        emptyLabel={value.length ? 'Add another level…' : 'Add level…'}
        newLabel="+ New level name…"
      />
    </div>
  );
}
