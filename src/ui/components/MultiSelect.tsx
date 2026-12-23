/**
 * A compact multi-select dropdown built on the native <details> element:
 * click the summary to open a list of checkboxes. Options with a `group` get a heading
 * where their group starts (list them group by group).
 */
import { Fragment, useEffect, useRef } from 'react';

export interface Option {
  value: string;
  label: string;
  group?: string;
}

interface Props {
  label: string;
  options: Option[];
  selected: string[];
  onChange: (selected: string[]) => void;
  className?: string;
  title?: string;
}

export default function MultiSelect({ label, options, selected, onChange, className = '', title }: Props) {
  const ref = useRef<HTMLDetailsElement>(null);

  // Close the menu when clicking anywhere outside it.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  const toggle = (value: string) =>
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);

  const summary =
    selected.length === 0
      ? 'All'
      : selected.length === 1
        ? (options.find((o) => o.value === selected[0])?.label ?? '1 selected')
        : `${selected.length} selected`;

  return (
    <details className={`multiselect ${className}`} ref={ref} title={title}>
      <summary>
        <span className="multiselect-label">{label}:</span> {summary}
      </summary>
      <div className="multiselect-menu">
        {options.length === 0 && <div className="muted">None yet</div>}
        {options.map((o, i) => (
          <Fragment key={o.value}>
            {o.group && o.group !== options[i - 1]?.group && <div className="multiselect-group muted">{o.group}</div>}
            <label className="row">
              <input type="checkbox" checked={selected.includes(o.value)} onChange={() => toggle(o.value)} />
              {o.label}
            </label>
          </Fragment>
        ))}
        {selected.length > 0 && (
          <button type="button" className="link" onClick={() => onChange([])}>
            Clear
          </button>
        )}
      </div>
    </details>
  );
}
