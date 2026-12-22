/** A row of buttons of which one is selected (Points/$, Month/List, Long/Short, grades…). */
import type { ReactNode } from 'react';

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
}

interface Props<T extends string> {
  options: SegmentedOption<T>[];
  /** The selected option, or null for none. */
  value: T | null;
  onChange: (value: T) => void;
  className?: string;
  title?: string;
}

export default function Segmented<T extends string>({ options, value, onChange, className = '', title }: Props<T>) {
  return (
    <div className={`segmented ${className}`} title={title}>
      {options.map((o) => (
        <button key={o.value} type="button" className={o.value === value ? 'selected' : ''} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
