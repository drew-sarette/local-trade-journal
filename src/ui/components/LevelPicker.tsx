/**
 * The key levels a trade was taken at (names only, e.g. "PDH", "VWAP"). Picked chips with ✕
 * to remove, and a dropdown to add one, or a new level name.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { createNamed } from '../../db/lists';
import { db } from '../../db/schema';
import QuickAddSelect from './QuickAddSelect';

interface Props {
  value: string[];
  onChange: (levelNameIds: string[]) => void;
}

export default function LevelPicker({ value, onChange }: Props) {
  const names = useLiveQuery(async () => (await db.levelNames.toArray()).filter((n) => !n.deleted), []);
  if (!names) return null;
  const nameOf = (id: string) => names.find((n) => n.id === id)?.name ?? '?';
  const chosen = new Set(value);
  // Archived names stay on trades that have them, but aren't offered for new ones.
  const pickable = names.filter((n) => !n.archived && !chosen.has(n.id)).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="level-list">
      {value.map((id) => (
        <span key={id} className="level selected">
          {nameOf(id)}
          <button type="button" className="link" title={`Remove ${nameOf(id)}`} onClick={() => onChange(value.filter((x) => x !== id))}>
            ✕
          </button>
        </span>
      ))}
      <QuickAddSelect
        options={pickable.map((n) => ({ value: n.id, label: n.name }))}
        value={null}
        onChange={(id) => id && !chosen.has(id) && onChange([...value, id])}
        onCreate={(name) => createNamed(db, 'levelNames', name)}
        emptyLabel={value.length ? 'Add another level…' : 'Add level…'}
        newLabel="+ New level name…"
      />
    </div>
  );
}
