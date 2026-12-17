/**
 * Pie (donut) chart used by the Stats page's pie cards. Slices on the "inner" ring are
 * groups of the "outer" slices that follow them (tag groups and their tags); without inner
 * slices it is a single ring. Colors are any CSS color. Hover and click are reported to
 * the parent, which shows the stats of the slice.
 */

const SIZE = 200;
const C = SIZE / 2;
const INNER = [40, 66] as const;
const OUTER = [70, 98] as const;
const SINGLE = [48, 98] as const;

/** One piece of the pie. */
export interface PieSlice {
  /** Unique within the pie. */
  key: string;
  name: string;
  color: string;
  count: number;
  ring: 'inner' | 'outer';
}

/** SVG path of a ring segment between radii r0–r1 and angles a0–a1 (radians, 0 = 12 o'clock). */
function segment(r0: number, r1: number, a0: number, a1: number): string {
  const span = Math.min(a1 - a0, Math.PI * 2 - 1e-4); // a full circle can't be one arc
  const end = a0 + span;
  const pt = (r: number, a: number) => `${(C + r * Math.sin(a)).toFixed(2)},${(C - r * Math.cos(a)).toFixed(2)}`;
  const large = span > Math.PI ? 1 : 0;
  return `M${pt(r1, a0)} A${r1},${r1} 0 ${large} 1 ${pt(r1, end)} L${pt(r0, end)} A${r0},${r0} 0 ${large} 0 ${pt(r0, a0)} Z`;
}

interface Props {
  /** In pie order: each inner (group) slice is followed by its outer slices. */
  slices: PieSlice[];
  total: number;
  /** What the counts are, for the center label: "trades", "tag uses". */
  countLabel: string;
  /** The slice being hovered or selected, if any. */
  active: string | null;
  selected: string | null;
  onHover: (key: string | null) => void;
  onSelect: (key: string) => void;
}

export default function DonutChart({ slices, total, countLabel, active, selected, onHover, onSelect }: Props) {
  const hasInner = slices.some((s) => s.ring === 'inner');
  const outer = hasInner ? OUTER : SINGLE;
  const paths: { slice: PieSlice; d: string }[] = [];
  // Outer slices go round the circle in order; a group's inner slice spans its tags.
  let angle = 0;
  let groupStart = 0;
  let pendingGroup: PieSlice | null = null;
  const closeGroup = () => {
    if (pendingGroup) paths.push({ slice: pendingGroup, d: segment(INNER[0], INNER[1], groupStart, angle) });
    pendingGroup = null;
  };
  for (const s of slices) {
    if (s.ring === 'inner') {
      closeGroup();
      pendingGroup = s;
      groupStart = angle;
      continue;
    }
    const a1 = angle + (s.count / total) * Math.PI * 2;
    paths.push({ slice: s, d: segment(outer[0], outer[1], angle, a1) });
    angle = a1;
  }
  closeGroup();

  const shown = slices.find((s) => s.key === active);
  return (
    <svg width={SIZE} height={SIZE} className="donut" role="img" aria-label={`${total} ${countLabel}`}>
      {paths.map(({ slice, d }) => (
        <path
          key={slice.key}
          d={d}
          style={{ fill: slice.color }}
          className={`pie-slice ${slice.key === selected ? 'selected' : ''}`}
          opacity={active === null || active === slice.key ? 1 : 0.4}
          onPointerEnter={() => onHover(slice.key)}
          onPointerLeave={() => onHover(null)}
          onClick={() => onSelect(slice.key)}
        >
          <title>{`${slice.name}: ${slice.count}`}</title>
        </path>
      ))}
      <text x={C} y={C - 4} textAnchor="middle" className="pie-total">
        {shown ? shown.count : total}
      </text>
      <text x={C} y={C + 14} textAnchor="middle" className="chart-note">
        {shown ? `${Math.round((shown.count / total) * 100)}%` : countLabel}
      </text>
    </svg>
  );
}
