/**
 * Settings → Playbooks: each playbook has a name, a description and a checklist that is
 * ticked on every trade using it. A deleted one stays on the trades that use it (with its
 * checklist) but leaves the picker; adding the same name again brings it back.
 *
 * A link to /settings/playbooks#playbook-<id> opens and scrolls to that playbook.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { changePlaybookChecklist, createNamed, renameNamed, setPlaybookDescription } from '../../db/lists';
import { db } from '../../db/schema';
import type { Playbook } from '../../domain/types';
import { ChecklistEditor } from './Checklist';
import { AutoSaveTextarea } from './fields';
import { AddBox, confirmDeleteNamed, InlineRename } from './ListManagers';

const anchor = (id: string) => `playbook-${id}`;

export function PlaybooksSection() {
  const playbooks = useLiveQuery(async () => (await db.playbooks.toArray()).filter((x) => !x.deleted).sort((a, b) => a.name.localeCompare(b.name)), []);
  const { hash } = useLocation();
  const [openId, setOpenId] = useState<string | null>(hash.startsWith('#playbook-') ? hash.slice('#playbook-'.length) : null);

  // Scroll to a linked playbook once the list has loaded.
  const loaded = playbooks !== undefined;
  useEffect(() => {
    if (loaded && openId && hash === `#${anchor(openId)}`) document.getElementById(anchor(openId))?.scrollIntoView({ block: 'start' });
  }, [loaded]);

  if (!playbooks) return null;

  return (
    <section className="card stack-tight" id="playbooks">
      <h2>Playbooks</h2>
      <p className="muted small">
        One playbook per trade. Its checklist shows on the trade's journal entry. Deleting a playbook takes it off this list and the picker; trades that use it keep it, with its checklist, until you change them. Adding a playbook with the same name again brings it back.
      </p>
      <div className="coach-prompt-editors">
        {playbooks.map((p) => (
          <PlaybookEditor key={p.id} playbook={p} open={openId === p.id} onToggle={(o) => setOpenId(o ? p.id : null)} />
        ))}
        {playbooks.length === 0 && <p className="muted small">None yet.</p>}
      </div>
      <AddBox
        placeholder="New playbook, e.g. Opening range breakout"
        onAdd={async (name) => {
          const id = await createNamed(db, 'playbooks', name);
          setOpenId(id);
        }}
      />
    </section>
  );
}

/** One playbook, folded to its name. */
function PlaybookEditor({ playbook, open, onToggle }: { playbook: Playbook; open: boolean; onToggle: (open: boolean) => void }) {
  const items = playbook.checklist;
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
        <InlineRename value={playbook.name} onSave={(name) => renameNamed(db, 'playbooks', playbook.id, name)} />
      </label>
      <label className="stack-tight">
        Description
        <AutoSaveTextarea
          value={playbook.description}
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
        <button type="button" className="link" onClick={() => void confirmDeleteNamed('playbooks', playbook, 'playbooks')}>
          Delete playbook
        </button>
      </div>
    </details>
  );
}
