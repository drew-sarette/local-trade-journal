/**
 * A small ⓘ button that shows a short explanation (and formula) of a stat.
 * Opens on hover and on keyboard focus; a tap toggles it on touch screens.
 */
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';

const BOX_WIDTH = 280;
import { helpFor, type StatHelp } from '../statsCatalog';

interface Props {
  /** A stat id from statsCatalog.ts, or the help itself. */
  help: string | StatHelp;
}

export default function InfoTip({ help }: Props) {
  const h = typeof help === 'string' ? helpFor(help) : help;
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<CSSProperties>({});

  // The box is placed for where the button was; close it when the page scrolls.
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener('scroll', close, { capture: true, passive: true });
    return () => window.removeEventListener('scroll', close, { capture: true });
  }, [open]);

  function show() {
    // Fixed to the window (so a scrolling table can't clip it), below the button, or
    // above it near the bottom of the screen, and kept inside the window sideways.
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const left = Math.max(8, Math.min(rect.left - 8, window.innerWidth - BOX_WIDTH - 8));
    const below = rect.bottom + 180 < window.innerHeight;
    setPos(below ? { left, top: rect.bottom + 6 } : { left, bottom: window.innerHeight - rect.top + 6 });
    setOpen(true);
  }

  return (
    <span ref={ref} className="infotip" onMouseEnter={show} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        className="infotip-button"
        aria-label={`About ${h.title}`}
        aria-describedby={open ? id : undefined}
        onFocus={show}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.stopPropagation(); // don't trigger a clickable table row
          if (open) setOpen(false);
          else show();
        }}
      >
        ⓘ
      </button>
      {open && (
        <span role="tooltip" id={id} className="infotip-box" style={{ ...pos, width: BOX_WIDTH }}>
          <strong>{h.title}</strong>
          <span>{h.text}</span>
          {h.formula && <code>{h.formula}</code>}
        </span>
      )}
    </span>
  );
}
