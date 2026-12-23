/**
 * The key levels a trade was taken at (names only, e.g. "PDH", "VWAP"). Picked chips, in
 * their level's color, with ✕ to remove, and a dropdown (by group) to add one, or a new level name.
 * A level deleted from the list stays on the trades marked with it, shown dashed, until removed here.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { createLevel } from '../../db/levelGroups';
import { db } from '../../db/schema';
import { UNGROUPED_LEVEL_COLOR } from '../../domain/levelGroups';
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
    return { levels, groups };
  }, []);
  if (!data) return null;
  const byId = new Map(data.levels.map((l) => [l.id, l]));
  const chosen = new Set(value);
  // Deleted levels stay on trades that have them, but aren't offered for new ones.
  const pickable = levelsByGroup(
    data.levels.filter((n) => !n.deleted && !chosen.has(n.id)),
    data.groups,
  );

  return (
    <div className="level-list">
      {value.map((id) => {
        const level = byId.get(id);
        const name = level?.name ?? '?';
        const gone = !level || level.deleted;
        return (
          <span key={id} className="taginput-chip" title={gone ? `${name} was deleted from your levels list (Settings → Level names). This trade keeps it until you remove it.` : undefined}>
            <ColorChip color={level?.color ?? UNGROUPED_LEVEL_COLOR} deleted={gone}>
              {name}
            </ColorChip>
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
        onCreate={(name) => createLevel(db, name, null)}
        emptyLabel={value.length ? 'Add another level…' : 'Add level…'}
        newLabel="+ New level name…"
      />
    </div>
  );
}
