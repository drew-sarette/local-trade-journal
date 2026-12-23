/** Which rows of a long table are on screen. Pure (see useWindowedRows.ts). */
export function windowRange(o: {
  count: number;
  rowHeight: number;
  /** Where the table body's top is, relative to the top of the screen (negative once scrolled past). */
  bodyTop: number;
  viewHeight: number;
  overscan: number;
}): { start: number; end: number } {
  const h = Math.max(1, o.rowHeight);
  const first = Math.floor(Math.max(0, -o.bodyTop) / h); // first row at or below the screen's top
  const last = Math.ceil((o.viewHeight - o.bodyTop) / h); // first row below the screen's bottom
  const start = Math.max(0, Math.min(o.count, first - o.overscan));
  const end = Math.max(start, Math.min(o.count, last + o.overscan));
  return { start, end };
}
