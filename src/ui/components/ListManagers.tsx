/** Settings sections for managing named lists (expense categories) and grades, and pieces shared by other list editors. */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import {
  addGrade,
  createNamed,
  deleteGrade,
  gradeUsage,
  moveGrade,
  renameGrade,
  renameNamed,
  setArchived,
  type NamedListTable,
} from '../../db/lists';
import { db } from '../../db/schema';

/** A text box that saves on blur/Enter; reverts and shows the error if saving fails. */
export function InlineRename({ value, onSave }: { value: string; onSave: (v: string) => Promise<void> }) {
  const [text, setText] = useState(value);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setText(value), [value]); // show renames made elsewhere
  async function commit() {
    if (text.trim() === value) return setText(value);
    try {
      await onSave(text);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setText(value);
    }
  }
  return (
    <span className="row">
      <input
        type="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      {error && <span className="loss small">{error}</span>}
    </span>
  );
}

/** Add box: type a name and press Enter. */
export function AddBox({ placeholder, onAdd }: { placeholder: string; onAdd: (name: string) => Promise<unknown> }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  async function add() {
    if (!text.trim()) return;
    try {
      await onAdd(text);
      setText('');
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <div className="row">
      <input type="text" value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void add()} />
      <button type="button" onClick={() => void add()}>
        Add
      </button>
      {error && <span className="loss small">{error}</span>}
    </div>
  );
}

/** A named list (expense categories): rename inline, archive / unarchive, add. */
export function NamedListManager({ table, title, help }: { table: NamedListTable; title: string; help: string }) {
  const items = useLiveQuery(async () => (await db[table].toArray()).filter((x) => !x.deleted).sort((a, b) => a.name.localeCompare(b.name)), [table]);
  if (!items) return null;
  const active = items.filter((x) => !x.archived);
  const archived = items.filter((x) => x.archived);

  return (
    <section className="card stack-tight">
      <h2>{title}</h2>
      <p className="muted small">{help}</p>
      {active.length === 0 && <p className="muted small">None yet.</p>}
      {active.map((x) => (
        <div key={x.id} className="row">
          <InlineRename value={x.name} onSave={(name) => renameNamed(db, table, x.id, name)} />
          <button type="button" className="link" onClick={() => void setArchived(db, table, x.id, true)}>
            Archive
          </button>
        </div>
      ))}
      <AddBox placeholder="New name" onAdd={(name) => createNamed(db, table, name)} />
      {archived.length > 0 && (
        <details>
          <summary className="muted">Archived ({archived.length})</summary>
          {archived.map((x) => (
            <div key={x.id} className="row">
              <span className="muted">{x.name}</span>
              <button type="button" className="link" onClick={() => void setArchived(db, table, x.id, false)}>
                Unarchive
              </button>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}

/** Grade scale: best first. Rename, reorder, add, remove (only when unused). */
export function GradeManager() {
  const grades = useLiveQuery(async () => (await db.grades.orderBy('sortOrder').toArray()).filter((g) => !g.deleted), []);
  const [error, setError] = useState<string | null>(null);
  if (!grades) return null;

  async function remove(id: string, label: string) {
    const used = await gradeUsage(db, id);
    if (used > 0) {
      setError(`"${label}" is used by ${used} trade(s): change those trades first.`);
      return;
    }
    if (!confirm(`Remove grade "${label}"?`)) return;
    await deleteGrade(db, id);
    setError(null);
  }

  return (
    <section className="card stack-tight">
      <h2>Grades</h2>
      <p className="muted small">Best grade first. The order is used when sorting trades by grade.</p>
      {grades.map((g, i) => (
        <div key={g.id} className="row">
          <InlineRename value={g.label} onSave={(label) => renameGrade(db, g.id, label)} />
          <button type="button" className="link" disabled={i === 0} onClick={() => void moveGrade(db, g.id, -1)} title="Move up">
            ▲
          </button>
          <button type="button" className="link" disabled={i === grades.length - 1} onClick={() => void moveGrade(db, g.id, 1)} title="Move down">
            ▼
          </button>
          <button type="button" className="link" onClick={() => void remove(g.id, g.label)}>
            Remove
          </button>
        </div>
      ))}
      {error && <p className="loss small">{error}</p>}
      <AddBox placeholder="New grade" onAdd={(label) => addGrade(db, label)} />
    </section>
  );
}
