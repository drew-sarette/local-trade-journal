/**
 * Plain-language callouts at the top of the Stats page: what is working ("Strengths") and
 * what is costing money ("Leaks"). See domain/highlights.ts for the rules.
 */
import { useMemo } from 'react';
import { entryHour } from '../../domain/performance';
import { weekdayOf, WEEKDAYS } from '../../domain/reports';
import { bestAndWorst, HIGHLIGHT_MIN_TRADES, loserTag, type GroupHighlight } from '../../domain/highlights';
import { breakdown } from '../../domain/stats';
import type { TradeRow, Unit } from '../../domain/tradeRows';
import { formatAmount } from '../format';
import type { JournalData } from '../hooks';
import { hourLabel, pct } from '../statFormat';
import InfoTip from './InfoTip';
import { tagLabel } from './TagChip';

interface Props {
  data: JournalData;
  rows: TradeRow[];
  unit: Unit;
  tz: string;
}

/** One highlight, ready to show: "<label>: <name> · <detail>". */
export interface HighlightLine {
  key: string;
  label: string;
  name: string;
  detail: string;
}
type Line = HighlightLine;

/** What is working (strengths) and what is costing money (leaks) in these trades. */
export function findHighlights({ data, rows, unit, tz }: Props): { strengths: Line[]; leaks: Line[] } {
  const closed = rows.filter((r) => r.trade.status === 'closed');
  const tagName = (id: string) => {
    const tag = data.tagById.get(id);
    return tag ? tagLabel(tag, data.categoryById) : '?';
  };

  // Each dimension: its name, how to group trades, and how to name a group.
  const dimensions: { noun: string; keysOf: (r: TradeRow) => string[]; name: (key: string) => string }[] = [
    { noun: 'playbook', keysOf: (r) => (r.playbookId ? [r.playbookId] : []), name: (k) => data.playbookById.get(k)?.name ?? '?' },
    { noun: 'tag', keysOf: (r) => r.tagIds.filter((id) => data.tagById.has(id)), name: tagName },
    { noun: 'hour', keysOf: (r) => [String(entryHour(r, tz))], name: (k) => hourLabel(Number(k)) },
    { noun: 'weekday', keysOf: (r) => [String(weekdayOf(r))], name: (k) => WEEKDAYS[Number(k)] },
  ];
  const found: (GroupHighlight & { name: string })[] = dimensions.flatMap((d) =>
    bestAndWorst(d.noun, breakdown(closed, d.keysOf, unit)).map((h) => ({ ...h, name: d.name(h.key) })),
  );
  const line = (h: GroupHighlight & { name: string }): Line => ({
    key: `${h.kind}-${h.dimension}`,
    label: `${h.kind === 'best' ? 'Best' : 'Worst'} ${h.dimension}`,
    name: h.name,
    detail: `${formatAmount(h.net, unit)} over ${h.trades} trades`,
  });
  const strengths = found.filter((h) => h.kind === 'best').map(line);
  const leaks = found.filter((h) => h.kind === 'worst').map(line);

  // Don't name the worst tag twice.
  const worstTag = found.find((h) => h.kind === 'worst' && h.dimension === 'tag')?.key;
  const lt = loserTag(closed, unit, new Set(data.tagById.keys()), undefined, new Set(worstTag ? [worstTag] : []));
  if (lt) {
    leaks.push({
      key: 'loser-tag',
      label: 'Most linked to losses',
      name: tagName(lt.tagId),
      detail: `on ${pct(lt.loserShare)} of losing trades (${lt.losers} of ${lt.ofLosers}), ${pct(lt.winnerShare)} of winners`,
    });
  }
  return { strengths, leaks };
}

export default function Highlights(props: Props) {
  const { data, rows, unit, tz } = props;
  const { strengths, leaks } = useMemo(() => findHighlights({ data, rows, unit, tz }), [data, rows, unit, tz]);
  return (
    <section className="card stack-tight highlights">
      <h2 className="with-tip">
        Highlights <InfoTip help="highlights" />
      </h2>
      {strengths.length + leaks.length === 0 ? (
        <p className="muted small">
          Nothing stands out yet. Highlights need groups of at least {HIGHLIGHT_MIN_TRADES} closed trades, so they appear as you log more trades (or widen
          the filters).
        </p>
      ) : (
        <div className="highlight-cols">
          <HighlightList title="Strengths" tone="win" lines={strengths} />
          <HighlightList title="Leaks" tone="loss" lines={leaks} />
        </div>
      )}
    </section>
  );
}

function HighlightList({ title, tone, lines }: { title: string; tone: 'win' | 'loss'; lines: Line[] }) {
  return (
    <div className="stack-tight">
      <div className={`mini-heading ${tone}`}>
        {tone === 'win' ? '▲' : '▼'} {title}
      </div>
      {lines.length === 0 ? (
        <span className="muted small">None stand out.</span>
      ) : (
        <ul className="highlight-list">
          {lines.map((l) => (
            <li key={l.key}>
              <span className="muted">{l.label}:</span> <strong>{l.name}</strong> <span className="muted">· {l.detail}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
