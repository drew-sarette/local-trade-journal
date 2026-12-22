/**
 * Form fields that save automatically.
 * - NumberField saves when you leave the field or press Enter (empty = no value).
 * - AutoSaveTextarea saves shortly after you stop typing, and when you leave the field.
 * Both also work as plain inputs of a form that is saved later (onSave sets the form's state).
 */
import { useEffect, useRef, useState } from 'react';

interface NumberFieldProps {
  value: number | null;
  onSave: (value: number | null) => void | Promise<void>;
  placeholder?: string;
  min?: number;
  step?: number | 'any';
  className?: string;
}

export function NumberField({ value, onSave, placeholder, min, step = 'any', className }: NumberFieldProps) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const [error, setError] = useState(false);
  const focused = useRef(false);

  // When the stored value changes elsewhere, show it, unless the user is typing here.
  useEffect(() => {
    if (!focused.current) setText(value === null ? '' : String(value));
  }, [value]);

  async function commit() {
    const trimmed = text.trim();
    const next = trimmed === '' ? null : Number(trimmed);
    if (next !== null && (!Number.isFinite(next) || (min !== undefined && next < min))) {
      setError(true);
      return;
    }
    setError(false);
    if (next !== value) {
      try {
        await onSave(next);
      } catch {
        setError(true);
      }
    }
  }

  return (
    <input
      type="number"
      inputMode="decimal"
      className={`${className ?? ''} ${error ? 'invalid' : ''}`}
      value={text}
      placeholder={placeholder}
      min={min}
      step={step}
      onFocus={() => (focused.current = true)}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        focused.current = false;
        void commit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

interface TextareaProps {
  value: string;
  onSave: (value: string) => void | Promise<void>;
  placeholder?: string;
  rows?: number;
  /** Offer an "Insert template" button that adds this text (hidden once its first line is in the notes). */
  template?: string;
  /** Show "Saving…/Saved" (default true); off where onSave only updates a form. */
  showStatus?: boolean;
}

export function AutoSaveTextarea({ value, onSave, placeholder, rows = 6, template, showStatus = true }: TextareaProps) {
  const [text, setText] = useState(value);
  const [status, setStatus] = useState<'saved' | 'pending'>('saved');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const focused = useRef(false);
  const latest = useRef({ text, value, onSave });
  latest.current = { text, value, onSave };

  useEffect(() => {
    if (!focused.current) setText(value);
  }, [value]);

  const save = async () => {
    clearTimeout(timer.current);
    const { text: t, value: v, onSave: save } = latest.current;
    if (t !== v) await save(t);
    setStatus('saved');
  };

  // Save any pending text when this field disappears (e.g. navigating to another page).
  useEffect(() => () => void save(), []);

  return (
    <div className="textarea-wrap">
      <textarea
        value={text}
        rows={rows}
        placeholder={placeholder}
        onFocus={() => (focused.current = true)}
        onChange={(e) => {
          setText(e.target.value);
          setStatus('pending');
          clearTimeout(timer.current);
          timer.current = setTimeout(() => void save(), 600);
        }}
        onBlur={() => {
          focused.current = false;
          void save();
        }}
      />
      {showStatus && <span className="save-status muted">{status === 'pending' ? 'Saving…' : 'Saved'}</span>}
      {template && !text.includes(template.split('\n')[0]) && (
        <button
          type="button"
          className="link small insert-template"
          // Keep the cursor in the notes, so typing isn't interrupted.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setText((t) => (t.trim() ? `${t.trimEnd()}\n\n${template}` : template));
            setStatus('pending');
            clearTimeout(timer.current);
            timer.current = setTimeout(() => void save(), 600);
          }}
        >
          Insert template
        </button>
      )}
    </div>
  );
}
