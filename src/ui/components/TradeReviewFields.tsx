/**
 * The review fields of a trade: playbook and its checklist, grade, initial stop (with the
 * risk and P&L in R it sets), MAE/MFE, tags, levels and notes. Used by the trade's page,
 * which saves each change as it's made, and by the Log a trade form, which keeps them
 * until the trade is saved: each page decides what a change does.
 */
import type { ReactNode } from 'react';
import { createNamed } from '../../db/lists';
import type { ReviewFields } from '../../db/journal';
import { db } from '../../db/schema';
import { excursionDollars, rMultiple } from '../../domain/tradeRows';
import type { ChecklistItem, Direction, Grade, Playbook } from '../../domain/types';
import { formatMoney, formatPoints, formatPrice, formatR, pnlClass } from '../format';
import { Checklist } from './Checklist';
import { AutoSaveTextarea, NumberField } from './fields';
import GradePicker from './GradePicker';
import LevelPicker from './LevelPicker';
import QuickAddSelect from './QuickAddSelect';
import TagInput from './TagInput';

/** What the stop and MAE/MFE are measured against: the trade's entry, size and P&L. */
export interface Position {
  avgEntry: number;
  direction: Direction;
  totalQty: number;
  /** Net P&L in dollars, null while unknown (e.g. no exit). */
  pnlNet: number | null;
  pointValue: number;
}

interface Props {
  values: ReviewFields;
  /** Null until the entry, size and contract are known (Log a trade): no readouts then. */
  position: Position | null;
  /** Every playbook, deleted ones too (a trade can still use a deleted one). */
  playbooks: Playbook[];
  /** Every grade in scale order, deleted ones too (a trade can still have a deleted one). */
  grades: Grade[];
  /** A change to any field but the playbook and the checklist ticks. */
  onChange: (patch: Partial<Omit<ReviewFields, 'playbookId' | 'checklist'>>) => void;
  /** Another playbook: its ticks go with the old one (asked first if any are ticked). */
  onPlaybook: (playbookId: string | null) => void;
  onTick: (item: ChecklistItem, checked: boolean) => void;
  /** Next to the playbook's checklist title, e.g. an "Edit playbook" link. */
  playbookAction?: (playbook: Playbook) => ReactNode;
  /** Under the playbook, e.g. whether the trade followed it. */
  afterPlaybook?: ReactNode;
  /** Under the levels, e.g. where MAE/MFE came from. */
  afterLevels?: ReactNode;
  /** Show "Saving…/Saved" by the notes (only where they save as you type). */
  notesStatus?: boolean;
  /** The tags of the trade's day, shown with its tags: the trade has them too. */
  dayTagIds?: string[];
}

export default function TradeReviewFields(props: Props) {
  const { values, position, onChange } = props;
  const playbook = props.playbooks.find((p) => p.id === values.playbookId) ?? null;
  // Deleted playbooks are left out, except the one this trade already uses.
  const options = props.playbooks
    .filter((p) => !p.deleted || p.id === values.playbookId)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => ({ value: p.id, label: p.deleted ? `${p.name} (deleted)` : p.name }));
  // A plausible stop for the placeholder: 10 points on the losing side of the entry.
  const exampleStop = position ? ` e.g. ${formatPrice(position.avgEntry + (position.direction === 'long' ? -10 : 10))}` : '';
  const dollars = (points: number | null) => (position ? formatMoney(excursionDollars(points, position, position.pointValue)) || '—' : '—');

  return (
    <>
      <div className="field-grid">
        <label>
          Playbook
          <QuickAddSelect
            options={options}
            value={values.playbookId}
            onChange={(playbookId) => {
              const ticked = values.checklist.length;
              if (ticked > 0 && !confirm(`Change the playbook? The ${ticked} ticked checklist item(s) of the current one will be cleared.`)) return;
              props.onPlaybook(playbookId);
            }}
            onCreate={(name) => createNamed(db, 'playbooks', name)}
            newLabel="+ New playbook…"
          />
        </label>
        <div>
          <div className="field-label">Grade</div>
          <GradePicker grades={props.grades} value={values.gradeId} onChange={(gradeId) => onChange({ gradeId })} />
        </div>
      </div>

      {playbook && (
        <div className="playbook-panel stack-tight">
          {playbook.description.trim() && <p className="playbook-description small">{playbook.description}</p>}
          <Checklist
            title={`${playbook.name} checklist`}
            items={playbook.checklist}
            ticked={values.checklist}
            onToggle={props.onTick}
            emptyText="This playbook has no checklist yet."
            action={props.playbookAction?.(playbook)}
          />
        </div>
      )}
      {props.afterPlaybook}

      <div className="field-grid risk-grid">
        <label>
          Initial stop (price)
          <NumberField value={values.stopPrice} onSave={(stopPrice) => onChange({ stopPrice })} placeholder={`price,${exampleStop}`} />
          <span className="field-hint">The price your stop was at when you entered, not a distance in points.</span>
        </label>
        <div>
          <div className="field-label">Risk and P&amp;L in R</div>
          <RiskReadout position={position} stopPrice={values.stopPrice} />
        </div>

        <label>
          MAE (points)
          <NumberField value={values.maePoints} min={0} onSave={(maePoints) => onChange({ maePoints })} placeholder="points, e.g. 4.5" />
          <span className="field-hint">Most the trade went against you: points per contract from your average entry, not a price.</span>
        </label>
        <div>
          <div className="field-label">MAE ($)</div>
          <div>{dollars(values.maePoints)}</div>
        </div>

        <label>
          MFE (points)
          <NumberField value={values.mfePoints} min={0} onSave={(mfePoints) => onChange({ mfePoints })} placeholder="points, e.g. 12" />
          <span className="field-hint">Most the trade went in your favor: points per contract from your average entry, not a price.</span>
        </label>
        <div>
          <div className="field-label">MFE ($)</div>
          <div>{dollars(values.mfePoints)}</div>
        </div>
      </div>

      <label className="stack-tight">
        Tags
        <TagInput kind="trade" value={values.tagIds} onChange={(tagIds) => onChange({ tagIds })} inherited={props.dayTagIds} />
      </label>
      <div className="stack-tight">
        <span className="field-label">Levels the trade was taken at</span>
        <LevelPicker value={values.levelNameIds} onChange={(levelNameIds) => onChange({ levelNameIds })} />
      </div>
      {props.afterLevels}

      <label className="stack-tight">
        Notes
        <AutoSaveTextarea
          value={values.notes}
          onSave={(notes) => onChange({ notes })}
          placeholder="What happened? What did you see?"
          showStatus={props.notesStatus}
        />
      </label>
    </>
  );
}

/**
 * What the stop means: the risk it set (points per contract, and dollars for the position)
 * and the trade's P&L in R. Warns when the stop can't be a stop price for this trade.
 */
function RiskReadout({ position: p, stopPrice }: { position: Position | null; stopPrice: number | null }) {
  if (!p) return <div className="muted small">Enter the contract, contracts and entry price first.</div>;
  if (stopPrice === null) return <div className="muted small">Enter the stop price to see the risk it set and the P&amp;L in R (net P&amp;L ÷ risk).</div>;
  const riskPoints = Math.abs(p.avgEntry - stopPrice);
  const riskDollars = riskPoints * p.pointValue * p.totalQty;
  const wrongSide = p.direction === 'long' ? stopPrice >= p.avgEntry : stopPrice <= p.avgEntry;
  const r = rMultiple(p, stopPrice, p.pointValue);
  // A stop more than 20% from the entry is almost certainly a distance typed as a price.
  const looksLikeDistance = riskPoints > p.avgEntry * 0.2;
  if (looksLikeDistance)
    return (
      <span className="field-warning">
        This looks like a distance, not a price. Enter the price of the stop: a {stopPrice}-point stop on this {p.direction} is{' '}
        {formatPrice(p.avgEntry + (p.direction === 'long' ? -stopPrice : stopPrice))}.
      </span>
    );
  if (wrongSide)
    return (
      <span className="field-warning">
        The stop is {p.direction === 'long' ? 'at or above' : 'at or below'} your entry ({formatPrice(p.avgEntry)}) on a {p.direction}: enter where
        the stop was when you entered.
      </span>
    );
  return (
    <div className="stack-tight">
      <div>
        Risk {formatPoints(riskPoints, false)} = {formatMoney(riskDollars)}
        <span className="muted small">
          {' '}
          ({p.totalQty} contract{p.totalQty === 1 ? '' : 's'})
        </span>
        {r !== null && (
          <>
            {' '}
            · P&amp;L{' '}
            <strong className={pnlClass(r)}>
              {r > 0 ? '+' : ''}
              {formatR(r)}
            </strong>
          </>
        )}
      </div>
      <span className="field-hint">
        R = net P&amp;L ÷ risk.{r !== null && ` ${formatR(r)} means you ${r >= 0 ? 'made' : 'lost'} ${Math.abs(r).toFixed(2)} times what you risked.`}
      </span>
    </div>
  );
}
