/**
 * The AI coach button: floats in the lower right corner of Trade stats. It opens a list of
 * coach prompts (Settings → AI coach prompts); picking one copies that prompt plus the trades
 * on the page (the current filters) as one document, to paste into Claude or another AI chat.
 * Nothing is sent anywhere from here, and account names are never included (coach/coachPacket.ts).
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { setSetting } from '../../db/settings';
import { db } from '../../db/schema';
import type { TradeFilter } from '../../domain/filters';
import { dateInZone } from '../../domain/time';
import type { TradeRow, Unit } from '../../domain/tradeRows';
import { buildCoachPacket, DEFAULT_COACH_OPTIONS, estimateTokens, type CoachOptions } from '../coach/coachPacket';
import { DEFAULT_COACH_PROMPTS, type CoachPrompt } from '../coach/prompts';
import { useDayIndex, useSettings, type JournalData } from '../hooks';

const TRADE_LIMITS = [50, 150, 300, 1000];

interface Props {
  data: JournalData;
  /** The trades on the page (already filtered). */
  rows: TradeRow[];
  filter: TradeFilter;
  unit: Unit;
  tz: string;
}

type Status = { kind: 'copied' | 'downloaded'; name: string; trades: number; tokens: number } | { kind: 'failed'; name: string };

export default function CoachButton({ data, rows, filter, unit, tz }: Props) {
  const settings = useSettings();
  const index = useDayIndex();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const prompts = settings.coachPrompts ?? DEFAULT_COACH_PROMPTS;
  const options: CoachOptions = { ...DEFAULT_COACH_OPTIONS, ...settings.coachOptions };
  const setOptions = (patch: Partial<CoachOptions>) => {
    const { includeNotes, includeTrades, maxTrades } = { ...options, ...patch };
    void setSetting(db, 'coachOptions', { includeNotes, includeTrades, maxTrades });
  };
  const closedCount = rows.filter((r) => r.trade.status === 'closed').length;

  // Close on Escape or a click outside the panel.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  // Built on click, not on every render: the document is only needed when you pick a prompt.
  function build(prompt: CoachPrompt) {
    const today = dateInZone(new Date().toISOString(), tz);
    const packet = buildCoachPacket({ data, rows, filter, unit, tz, dayByDate: index?.dayByDate ?? new Map(), today, options, prompt: prompt.text });
    return { packet, today };
  }

  async function copy(prompt: CoachPrompt) {
    const { packet } = build(prompt);
    try {
      await navigator.clipboard.writeText(packet.text);
      setStatus({ kind: 'copied', name: prompt.name, trades: packet.closedTrades, tokens: estimateTokens(packet.text) });
    } catch {
      setStatus({ kind: 'failed', name: prompt.name }); // e.g. the browser refused clipboard access
    }
  }

  function download(prompt: CoachPrompt) {
    const { packet, today } = build(prompt);
    const slug = prompt.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'prompt';
    const url = URL.createObjectURL(new Blob([packet.text], { type: 'text/markdown' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `coach-${slug}-${today}.md`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus({ kind: 'downloaded', name: prompt.name, trades: packet.closedTrades, tokens: estimateTokens(packet.text) });
  }

  return (
    <div className="coach-fab-wrap" ref={wrapRef}>
      {open && (
        <div className="coach-panel card" role="dialog" aria-label="AI coach">
          <div className="coach-panel-head">
            <strong>AI coach</strong>
            <button type="button" className="link" title="Close" onClick={() => setOpen(false)}>
              ✕
            </button>
          </div>
          {closedCount === 0 ? (
            <p className="muted small">No closed trades on this page. Change the filters to pick some.</p>
          ) : (
            <p className="muted small">
              Pick a prompt to copy it with the {closedCount} closed trade{closedCount === 1 ? '' : 's'} on this page, then paste it into{' '}
              <a href="https://claude.ai/new" target="_blank" rel="noreferrer">
                Claude
              </a>{' '}
              or another AI chat.
            </p>
          )}

          <ul className="coach-prompts">
            {prompts.map((p) => (
              <li key={p.id}>
                <button type="button" className="coach-prompt" disabled={closedCount === 0} onClick={() => void copy(p)} title="Copy prompt and trades">
                  <strong>{p.name}</strong>
                  <span className="muted small">{p.text.trim().split('\n')[0] || '(empty prompt)'}</span>
                </button>
                <button type="button" className="coach-download" disabled={closedCount === 0} onClick={() => download(p)} title="Download as a Markdown file">
                  ↓
                </button>
              </li>
            ))}
            {prompts.length === 0 && <li className="muted small">No prompts. Add one in Settings.</li>}
          </ul>

          {status && (
            <p className={`small ${status.kind === 'failed' ? 'loss' : 'win'}`} role="status">
              {status.kind === 'failed'
                ? `Couldn’t copy “${status.name}”. Use ↓ to download it instead.`
                : `${status.kind === 'copied' ? 'Copied' : 'Downloaded'} “${status.name}” with ${status.trades} trades (about ${status.tokens.toLocaleString()} tokens).`}
            </p>
          )}

          <details className="coach-include">
            <summary>Include</summary>
            <label className="row check">
              <input type="checkbox" checked={options.includeNotes} onChange={(e) => setOptions({ includeNotes: e.target.checked })} />
              Journal notes
            </label>
            <label className="row check">
              <input type="checkbox" checked={options.includeTrades} onChange={(e) => setOptions({ includeTrades: e.target.checked })} />
              List of trades, last
              <select value={options.maxTrades} disabled={!options.includeTrades} onChange={(e) => setOptions({ maxTrades: Number(e.target.value) })}>
                {TRADE_LIMITS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <p className="muted small">Account names are never included.</p>
          </details>

          <Link className="small" to="/settings#coach-prompts" onClick={() => setOpen(false)}>
            Edit prompts…
          </Link>
        </div>
      )}
      <button
        type="button"
        className="coach-fab"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          setStatus(null);
        }}
      >
        <span aria-hidden="true">✦</span> AI coach
      </button>
    </div>
  );
}
