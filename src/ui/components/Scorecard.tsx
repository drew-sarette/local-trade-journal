/**
 * The trader scorecard: net expectancy in R, win rate against the break-even win rate,
 * how much of their move winners kept, winners' MAE and losers' MFE, and (optionally) the
 * expectancy of the trade after a streak. See domain/scorecard.ts for the definitions.
 */
import { useMemo, type ReactNode } from 'react';
import { buildScorecard, type Avg, type Scorecard as Card, type StreakId } from '../../domain/scorecard';
import type { TradeRow } from '../../domain/tradeRows';
import { pnlClass } from '../format';
import { SCORECARD_HELP } from '../scorecardHelp';
import { pct } from '../statFormat';
import type { StatHelp } from '../statsCatalog';
import InfoTip from './InfoTip';

/** Rows with fewer trades than this are greyed out in the streak table. */
export const STREAK_MIN_TRADES = 5;

export const STREAK_LABELS: Record<StreakId, string> = {
  all: 'Any trade',
  win1: 'After a win',
  win2: 'After 2 wins in a row',
  loss1: 'After a loss',
  loss2: 'After 2 losses in a row',
};

/** 0.3 → "+0.30R"; null → "—". */
export const rText = (x: number | null, signed = true) => (x === null ? '—' : `${signed && x > 0 ? '+' : ''}${x.toFixed(2)}R`);
const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

interface Props {
  rows: TradeRow[];
  title?: ReactNode;
  /** Shown at the right of the header, e.g. a link. */
  action?: ReactNode;
  /** Text in the coverage line, e.g. "Last 30 days". */
  caption?: ReactNode;
  /** Show the five measures. */
  measures?: boolean;
  /** Show the expectancy-after-a-streak table under the measures. */
  streaks?: boolean;
}

export default function Scorecard({ rows, title = 'Trader scorecard', action, caption, measures = true, streaks = true }: Props) {
  const s = useMemo(() => buildScorecard(rows), [rows]);

  return (
    <section className="card scorecard">
      <div className="row spread">
        <h2 className="with-tip">
          {title} <InfoTip help={SCORECARD_HELP.card} />
        </h2>
        {action}
      </div>
      <p className="muted small">
        {caption ? <>{caption} · </> : null}
        {s.trades === 0
          ? `No closed trades with a stop price${s.closedTrades ? ` (${count(s.closedTrades, 'closed trade')} without one)` : ''}. Enter the stop on a trade's page to measure it in R.`
          : `Measured in R from ${s.trades} of ${count(s.closedTrades, 'closed trade')}: those with a stop price.`}
      </p>
      {s.trades > 0 && (
        <>
          {measures && <Measures s={s} />}
          {streaks && <StreakTable s={s} />}
        </>
      )}
    </section>
  );
}

function Item({ label, help, value, valueClass = '', bar, sub }: { label: string; help: StatHelp; value: ReactNode; valueClass?: string; bar?: ReactNode; sub: ReactNode }) {
  return (
    <div className="scorecard-item">
      <span className="muted small with-tip">
        {label} <InfoTip help={help} />
      </span>
      <span className={`scorecard-value ${valueClass}`}>{value}</span>
      {bar}
      <span className="muted small">{sub}</span>
    </div>
  );
}

/** A 0–100% bar filled to `value`, with a tick at `mark`. */
function Bar({ value, mark, className = '', label }: { value: number; mark?: number; className?: string; label: string }) {
  return (
    <span className="scorecard-bar" role="img" aria-label={label}>
      <span className={className} style={{ width: `${clamp01(value) * 100}%` }} />
      {mark !== undefined && <i style={{ left: `${clamp01(mark) * 100}%` }} />}
    </span>
  );
}

const avgSub = (a: Avg, what: string, none: string) => (a.count ? `${what} · ${count(a.count, 'trade')}` : none);

function Measures({ s }: { s: Card }) {
  const edge = s.winRate !== null && s.breakevenWinRate !== null ? s.winRate - s.breakevenWinRate : null;
  const edgePts = edge === null ? null : Math.round(edge * 100);
  return (
    <div className="scorecard-grid">
      <Item
        label="Net expectancy"
        help={SCORECARD_HELP.expectancy}
        value={
          <>
            {rText(s.expectancyR)} <span className="muted">per trade</span>
          </>
        }
        valueClass={pnlClass(s.expectancyR)}
        sub={`average win ${rText(s.avgWinR)} · average loss ${rText(s.avgLossR)}`}
      />
      <Item
        label="Win rate vs break-even"
        help={SCORECARD_HELP.winRate}
        value={
          <>
            {pct(s.winRate)} <span className="muted">vs {pct(s.breakevenWinRate)} needed</span>
          </>
        }
        valueClass={pnlClass(edge)}
        bar={
          s.winRate !== null && (
            <Bar
              value={s.winRate}
              mark={s.breakevenWinRate ?? undefined}
              className={pnlClass(edge)}
              label={`Win rate ${pct(s.winRate)}, break-even ${pct(s.breakevenWinRate)}`}
            />
          )
        }
        sub={
          edgePts === null
            ? '—'
            : `${edgePts > 0 ? `${edgePts} points above` : edgePts < 0 ? `${-edgePts} points below` : 'exactly at'} break-even · ${s.wins} won, ${s.losses} lost`
        }
      />
      <Item
        label="Winners: MFE vs realized"
        help={SCORECARD_HELP.capture}
        value={
          s.winnersMfeR.count ? (
            <>
              {rText(s.winnersRealizedR.value, false)} <span className="muted">of {rText(s.winnersMfeR.value, false)}</span>
            </>
          ) : (
            '—'
          )
        }
        bar={s.capture !== null && <Bar value={s.capture} label={`Kept ${pct(s.capture)} of the move`} />}
        sub={s.winnersMfeR.count ? `kept ${pct(s.capture)} of the move · ${count(s.winnersMfeR.count, 'winner')}` : 'no winners with an MFE yet'}
      />
      <Item
        label="Winners: average MAE"
        help={SCORECARD_HELP.winnersMae}
        value={rText(s.winnersMaeR.value, false)}
        sub={avgSub(s.winnersMaeR, 'against you before working', 'no winners with an MAE yet')}
      />
      <Item
        label="Losers: average MFE"
        help={SCORECARD_HELP.losersMfe}
        value={rText(s.losersMfeR.value, false)}
        sub={avgSub(s.losersMfeR, 'in your favor before turning', 'no losers with an MFE yet')}
      />
    </div>
  );
}

function StreakTable({ s }: { s: Card }) {
  return (
    <div className="stack-tight">
      <h3 className="with-tip">
        Expectancy after a streak <InfoTip help="afterStreak" />
      </h3>
      <div className="table-scroll">
        <table className="table">
          <thead>
            <tr>
              <th>Next trade</th>
              <th className="num">Trades</th>
              <th className="num">Win rate</th>
              <th className="num">Expectancy</th>
            </tr>
          </thead>
          <tbody>
            {s.afterStreak.map((x) => (
              <tr key={x.id} className={x.id !== 'all' && x.trades < STREAK_MIN_TRADES ? 'small-sample' : ''}>
                <td>{x.id === 'all' ? <strong>{STREAK_LABELS[x.id]}</strong> : STREAK_LABELS[x.id]}</td>
                <td className="num">{x.trades}</td>
                <td className="num">{pct(x.winRate)}</td>
                <td className="num">
                  <strong className={x.trades >= STREAK_MIN_TRADES || x.id === 'all' ? pnlClass(x.expectancyR) : ''}>{rText(x.expectancyR)}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
