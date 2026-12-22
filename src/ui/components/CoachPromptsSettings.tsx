/**
 * Settings → AI coach prompts: edit, add, reorder and delete the prompts listed by the AI coach
 * button on Trade stats. Stored in the `coachPrompts` setting, so they sync like other settings.
 */
import { useEffect, useState } from 'react';
import { getSetting, setSetting } from '../../db/settings';
import { db } from '../../db/schema';
import { DEFAULT_COACH_PROMPTS, type CoachPrompt } from '../coach/prompts';
import { useSettings } from '../hooks';

export function CoachPromptsSection() {
  const prompts = useSettings().coachPrompts ?? DEFAULT_COACH_PROMPTS;
  const [openId, setOpenId] = useState<string | null>(null);
  // Each change applies to the latest saved list, not this render's copy, so two quick
  // saves (e.g. leaving the name field, then the prompt field) can't undo each other.
  const save = (change: (current: CoachPrompt[]) => CoachPrompt[]) =>
    void (async () => setSetting(db, 'coachPrompts', change((await getSetting(db, 'coachPrompts')) ?? DEFAULT_COACH_PROMPTS)))();

  function move(id: string, by: number) {
    save((list) => {
      const i = list.findIndex((p) => p.id === id);
      const j = i + by;
      if (i < 0 || j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }

  function add() {
    const p = { id: crypto.randomUUID(), name: '', text: '' };
    save((list) => [...list, p]);
    setOpenId(p.id);
  }

  function restore() {
    if (!confirm('Put the built-in prompts back as they were? Your own prompts are kept.')) return;
    const builtIn = new Map(DEFAULT_COACH_PROMPTS.map((p) => [p.id, p]));
    save((list) => [...DEFAULT_COACH_PROMPTS.filter((d) => !list.some((p) => p.id === d.id)), ...list.map((p) => builtIn.get(p.id) ?? p)]);
  }

  return (
    <section className="card stack-tight" id="coach-prompts">
      <h2>AI coach prompts</h2>
      <p className="muted small">
        Listed by <strong>✦ AI coach</strong> in the quick actions button (lower right) on Trade stats. Picking one copies the prompt followed by the trades on the page, to paste
        into Claude or another AI chat. Write what you want the AI to do with your data.
      </p>
      <div className="coach-prompt-editors">
        {prompts.map((p, i) => (
          <PromptEditor
            key={p.id}
            prompt={p}
            open={openId === p.id}
            onToggle={(o) => setOpenId(o ? p.id : null)}
            onSave={(patch) => save((list) => list.map((x) => (x.id === p.id ? { ...x, ...patch } : x)))}
            onDelete={() => {
              if (confirm(`Delete the prompt “${p.name || 'New prompt'}”?`)) save((list) => list.filter((x) => x.id !== p.id));
            }}
            onUp={i > 0 ? () => move(p.id, -1) : undefined}
            onDown={i < prompts.length - 1 ? () => move(p.id, 1) : undefined}
          />
        ))}
        {prompts.length === 0 && <p className="muted small">No prompts.</p>}
      </div>
      <div className="row">
        <button type="button" onClick={add}>
          Add prompt
        </button>
        <button type="button" className="link small" onClick={restore}>
          Restore built-in prompts
        </button>
      </div>
    </section>
  );
}

interface EditorProps {
  prompt: CoachPrompt;
  open: boolean;
  onToggle: (open: boolean) => void;
  onSave: (patch: Partial<CoachPrompt>) => void;
  onDelete: () => void;
  onUp?: () => void;
  onDown?: () => void;
}

/** One prompt, folded to its name. Edits are saved when a field loses focus. */
function PromptEditor({ prompt, open, onToggle, onSave, onDelete, onUp, onDown }: EditorProps) {
  const [name, setName] = useState(prompt.name);
  const [text, setText] = useState(prompt.text);
  // Pick up changes saved elsewhere (another device, Restore built-in prompts).
  useEffect(() => setName(prompt.name), [prompt.name]);
  useEffect(() => setText(prompt.text), [prompt.text]);

  return (
    <details className="coach-prompt-editor" open={open} onToggle={(e) => onToggle(e.currentTarget.open)}>
      <summary>{prompt.name || 'New prompt'}</summary>
      <label className="stack-tight">
        Name
        <input
          type="text"
          value={name}
          placeholder="e.g. Best playbooks"
          autoFocus={open && !prompt.name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            const v = name.trim() || 'Untitled prompt';
            setName(v);
            if (v !== prompt.name) onSave({ name: v });
          }}
        />
      </label>
      <label className="stack-tight">
        Prompt
        <textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text !== prompt.text && onSave({ text })} />
      </label>
      <div className="row">
        <button type="button" disabled={!onUp} onClick={onUp} title="Move up">
          ↑
        </button>
        <button type="button" disabled={!onDown} onClick={onDown} title="Move down">
          ↓
        </button>
        <button type="button" className="danger" onClick={onDelete}>
          Delete
        </button>
      </div>
    </details>
  );
}
