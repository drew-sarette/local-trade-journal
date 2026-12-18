/**
 * Settings → Playbooks: each playbook has a name, a description and a checklist that is
 * ticked on every trade using it. Playbooks are stored in the `setups` table (their earlier
 * name); archived ones stay on old trades but are hidden from the trade's picker.
 *
 * A link to /settings/playbooks#playbook-<id> opens and scrolls to that playbook.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { changePlaybookChecklist, createNamed, renameNamed, setArchived, setPlaybookDescription } from '../../db/lists';
import { db } from '../../db/schema';
import type { Setup } from '../../domain/types';
import { ChecklistEditor } from './Checklist';
import { AutoSaveTextarea } from './fields';
import { AddBox, InlineRename } from './ListManagers';

const anchor = (id: string) => `playbook-${id}`;

export function PlaybooksSection() {
  const playbooks = useLiveQuery(async () => (await db.setups.toArray()).filter((x) => !x.deleted).sort((a, b) => a.name.localeCompare(b.name)), []);
  const { hash } = useLocation();
  const [openId, setOpenId] = useState<string | null>(hash.startsWith('#playbook-') ? hash.slice('#playbook-'.length) : null);

  // Scroll to a linked playbook once the list has loaded.
  const loaded = playbooks !== undefined;
  useEffect(() => {
    if (loaded && openId && hash === `#${anchor(openId)}`) document.getElementById(anchor(openId))?.scrollIntoView({ block: 'start' });
  }, [loaded]);

  if (!playbooks) return null;
  const active = playbooks.filter((x) => !x.archived);
  const archived = playbooks.filter((x) => x.archived);

  return (
    <section className="card stack-tight" id="playbooks">
      <h2>Playbooks</h2>
      <p className="muted small">
        One playbook per trade. Its checklist shows on the trade's journal entry. Archived playbooks stay on old trades but are hidden from the picker.
      </p>
      <div className="coach-prompt-editors">
        {active.map((p) => (
          <PlaybookEditor key={p.id} playbook={p} open={openId === p.id} onToggle={(o) => setOpenId(o ? p.id : null)} />
        ))}
        {active.length === 0 && <p className="muted small">None yet.</p>}
      </div>
      <AddBox
        placeholder="New playbook, e.g. Opening range breakout"
        onAdd={async (name) => {
          const id = await createNamed(db, 'setups', name);
          setOpenId(id);
        }}
      />
      {archived.length > 0 && (
        <details>
          <summary className="muted">Archived ({archived.length})</summary>
          {archived.map((x) => (
            <div key={x.id} className="row">
              <span className="muted">{x.name}</span>
              <button type="button" className="link" onClick={() => void setArchived(db, 'setups', x.id, false)}>
                Unarchive
              </button>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}

/** One playbook, folded to its name. */
function PlaybookEditor({ playbook, open, onToggle }: { playbook: Setup; open: boolean; onToggle: (open: boolean) => void }) {
  const items = playbook.checklist ?? [];
  return (
    <details id={anchor(playbook.id)} className="coach-prompt-editor" open={open} onToggle={(e) => onToggle(e.currentTarget.open)}>
      <summary>
        {playbook.name}{' '}
        <span className="muted small">
          {items.length} checklist item{items.length === 1 ? '' : 's'}
        </span>
      </summary>
      <label className="stack-tight">
        Name
        <InlineRename value={playbook.name} onSave={(name) => renameNamed(db, 'setups', playbook.id, name)} />
      </label>
      <label className="stack-tight">
        Description
        <AutoSaveTextarea
          value={playbook.description ?? ''}
          onSave={(d) => setPlaybookDescription(db, playbook.id, d)}
          placeholder="When to take it: market context, entry trigger, stop, targets, what invalidates it…"
          rows={5}
        />
      </label>
      <div className="stack-tight">
        <span>Checklist</span>
        <ChecklistEditor
          items={items}
          save={(change) => changePlaybookChecklist(db, playbook.id, change)}
          placeholder="New item, e.g. Entered on a retest"
        />
      </div>
      <div className="row">
        <button type="button" className="link" onClick={() => void setArchived(db, 'setups', playbook.id, true)}>
          Archive playbook
        </button>
      </div>
    </details>
  );
}
