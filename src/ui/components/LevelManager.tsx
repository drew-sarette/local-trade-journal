/**
 * Settings section: level names, by group. A group's color is its levels' color: recoloring
 * the group recolors them, and a level moved into a group takes its color. A level can then
 * get a color of its own. Levels are archived, not deleted, so old trades keep them.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { renameNamed, setArchived } from '../../db/lists';
import { createLevel, createLevelGroup, deleteLevelGroup, recolorLevel, recolorLevelGroup, renameLevelGroup, setLevelGroup } from '../../db/levelGroups';
import { db } from '../../db/schema';
import type { LevelGroup, LevelName } from '../../domain/types';
import { AddBox, InlineRename } from './ListManagers';

export default function LevelManager() {
  const data = useLiveQuery(async () => {
    const [levels, groups] = await Promise.all([db.levelNames.toArray(), db.levelGroups.toArray()]);
    return {
      levels: levels.filter((l) => !l.deleted).sort((a, b) => a.name.localeCompare(b.name)),
      groups: groups.filter((g) => !g.deleted).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }, []);
  if (!data) return null;
  const active = data.levels.filter((l) => !l.archived);
  const archived = data.levels.filter((l) => l.archived);
  const sections: { group: LevelGroup | null; levels: LevelName[] }[] = [
    ...data.groups.map((g) => ({ group: g, levels: active.filter((l) => l.groupId === g.id) })),
    { group: null, levels: active.filter((l) => !l.groupId || !data.groups.some((g) => g.id === l.groupId)) },
  ];

  return (
    <section className="card stack-tight tag-manager">
      <h2>Level names</h2>
      <p className="muted small">
        Names of the key levels you trade at, e.g. "PDH", "VWAP", "ONL". Pick them on a trade to say which level(s) it was taken at.
        A group's color is the color of its levels: changing it recolors them all, and a level moved into a group takes its color.
        A level can still get a color of its own. Groups are only for display: each level name is used once, across all groups.
      </p>

      {sections.map(({ group, levels }) => (
        <div key={group?.id ?? 'none'} className="tag-group">
          <div className="row tag-group-header">
            {group ? (
              <>
                <input type="color" value={group.color} title="Group color (applies to all its levels)" onChange={(e) => void recolorLevelGroup(db, group.id, e.target.value)} />
                <InlineRename value={group.name} onSave={(name) => renameLevelGroup(db, group.id, name)} />
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    if (confirm(`Delete group "${group.name}"? Its levels are kept, without a group.`)) void deleteLevelGroup(db, group.id);
                  }}
                >
                  Delete group
                </button>
              </>
            ) : (
              <strong className="muted">No group</strong>
            )}
          </div>
          {levels.map((level) => (
            <div key={level.id} className="row tag-row">
              <input type="color" value={level.color} title="Level color" onChange={(e) => void recolorLevel(db, level.id, e.target.value)} />
              <InlineRename value={level.name} onSave={(name) => renameNamed(db, 'levelNames', level.id, name)} />
              <select value={level.groupId ?? ''} aria-label={`Group of ${level.name}`} onChange={(e) => void setLevelGroup(db, level.id, e.target.value || null)}>
                <option value="">No group</option>
                {data.groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <button type="button" className="link" onClick={() => void setArchived(db, 'levelNames', level.id, true)}>
                Archive
              </button>
            </div>
          ))}
          <div className="tag-row">
            <AddBox placeholder={group ? `New level in ${group.name}` : 'New level name'} onAdd={(name) => createLevel(db, name, group?.id ?? null)} />
          </div>
        </div>
      ))}

      <AddBox placeholder="New group, e.g. Session" onAdd={(name) => createLevelGroup(db, name)} />

      {archived.length > 0 && (
        <details>
          <summary className="muted">Archived ({archived.length})</summary>
          {archived.map((l) => (
            <div key={l.id} className="row">
              <span className="muted">{l.name}</span>
              <button type="button" className="link" onClick={() => void setArchived(db, 'levelNames', l.id, false)}>
                Unarchive
              </button>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}
