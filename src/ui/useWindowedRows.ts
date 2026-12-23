/**
 * Draw only the rows of a long table that are on screen (plus some above and below), as the
 * page scrolls. Every row stays in the table's data: sorting, filters and exports still see
 * all of them; the browser just doesn't lay out thousands of rows it isn't showing. The rows
 * above and below the drawn ones are replaced by two empty spacer rows of the same height.
 *
 * Needs rows of (nearly) equal height: their height is measured from the drawn rows.
 * Lists of up to `minRows` rows are drawn whole.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { windowRange } from './windowRange';

/** Rows drawn beyond the screen's top and bottom edges, so fast scrolling doesn't show gaps. */
const OVERSCAN = 20;
/** Until the first rows are measured. */
const GUESS_ROW_HEIGHT = 36;

export interface WindowedRows {
  /** Draw rows[start] up to (not including) rows[end]. */
  start: number;
  end: number;
  /** Heights of the spacer rows above and below the drawn rows (0 = leave it out). */
  padTop: number;
  padBottom: number;
  /** Put on the <tbody>. */
  bodyRef: (el: HTMLTableSectionElement | null) => void;
}

export function useWindowedRows(count: number, minRows = 150): WindowedRows {
  const enabled = count > minRows;
  const body = useRef<HTMLTableSectionElement | null>(null);
  const [rowHeight, setRowHeight] = useState(GUESS_ROW_HEIGHT);
  const [range, setRange] = useState({ start: 0, end: Math.min(count, minRows) });

  const update = useCallback(() => {
    const el = body.current;
    if (!enabled || !el) return;
    const next = windowRange({ count, rowHeight, bodyTop: el.getBoundingClientRect().top, viewHeight: window.innerHeight, overscan: OVERSCAN });
    setRange((r) => (r.start === next.start && r.end === next.end ? r : next));
  }, [enabled, count, rowHeight]);

  // Recompute on scroll and resize, at most once per frame.
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(() => ((frame = 0), update()));
    };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [enabled, update]);

  // Measure the drawn rows (spacers left out) after each draw; their average is the row height.
  useLayoutEffect(() => {
    const el = body.current;
    if (!enabled || !el) return;
    const rows = [...el.rows].filter((r) => !r.classList.contains('spacer'));
    if (!rows.length) return;
    const average = rows.reduce((sum, r) => sum + r.getBoundingClientRect().height, 0) / rows.length;
    if (average > 0 && Math.abs(average - rowHeight) > 0.5) setRowHeight(average);
  });

  const bodyRef = useCallback((el: HTMLTableSectionElement | null) => {
    body.current = el;
  }, []);

  if (!enabled) return { start: 0, end: count, padTop: 0, padBottom: 0, bodyRef };
  // A list that just got shorter: never draw past its end.
  const end = Math.min(range.end, count);
  const start = Math.min(range.start, end);
  return { start, end, padTop: start * rowHeight, padBottom: (count - end) * rowHeight, bodyRef };
}
