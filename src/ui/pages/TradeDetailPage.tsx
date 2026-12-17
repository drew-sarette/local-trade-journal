import { useLiveQuery } from 'dexie-react-hooks';
import type { ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { EMPTY_JOURNAL, setManualExcursion, updateJournal } from '../../db/journal';
import { db } from '../../db/schema';
import { tradeFillRows } from '../../domain/tradeFills';
import { excursionDollars, rMultiple } from '../../domain/tradeRows';
import type { Fill } from '../../domain/types';
import { formatDuration, formatInZone } from '../../domain/time';
import { createNamed } from '../../db/lists';
import DayLevelsEditor from '../components/DayLevelsEditor';
import { AutoSaveTextarea, NumberField } from '../components/fields';
import GradePicker from '../components/GradePicker';
import QuickAddSelect from '../components/QuickAddSelect';
import ScreenshotsEditor from '../components/ScreenshotsEditor';
import TagInput from '../components/TagInput';
import { formatAmount, formatDate, formatMoney, formatPrice, formatR, pnlClass } from '../format';
import { useSettings, useUnit } from '../hooks';

export default function TradeDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const settings = useSettings();
  const [unit] = useUnit();
  const tz = settings.displayTimeZone;

  // Load the trade, its journal entry, its fills and its contract spec together.
  const data = useLiveQuery(async () => {
    const trade = await db.trades.get(id);
    if (!trade) return null;
    const [journal, fills, spec, setups, grades] = await Promise.all([
      db.tradeJournals.get(id),
      db.fills.bulkGet(trade.allocations.map((a) => a.fillId)),
      db.contractSpecs.where('root').equals(trade.root).first(),
      db.setups.toArray(),
      db.grades.orderBy('sortOrder').toArray(),
    ]);
    const fillsById = new Map(fills.filter((f): f is Fill => !!f).map((f) => [f.id, f]));
    return {
      trade,
      journal: journal ?? null,
      fillsById,
      pointValue: spec?.pointValue ?? 1,
      setups: setups.filter((x) => !x.deleted).sort((a, b) => a.name.localeCompare(b.name)),
      grades: grades.filter((g) => !g.deleted),
    };
  }, [id]);

  const back = (
    <button type="button" className="link" onClick={() => navigate(-1)}>
      ← Back
    </button>
  );
  if (data === undefined) return <p className="muted">Loading…</p>;
  if (data === null) {
    return (
      <div className="stack">
        {back}
        <p>Trade not found.</p>
      </div>
    );
  }

  const { trade, pointValue } = data;
  const journal = data.journal ?? { ...EMPTY_JOURNAL };
  const r = rMultiple(trade, journal.stopPrice, pointValue);
  const fills = tradeFillRows(trade, data.fillsById);
  const dateTime = (iso: string | null) => (iso ? formatInZone(iso, tz, 'MM/dd/yyyy HH:mm:ss') : '—');
  const save = (patch: Parameters<typeof updateJournal>[2]) => updateJournal(db, trade.id, patch);

  return (
    <div className="stack">
      {back}

      <div className="row spread">
        <h1>
          {trade.symbol} <span className={`dir-${trade.direction}`}>{trade.direction === 'long' ? 'Long' : 'Short'}</span>{' '}
          <span className="muted">· {formatDate(trade.tradingDate)}</span>
          {trade.status === 'open' && <span className="badge">Open</span>}
        </h1>
        {/* Headline in the chosen unit; the Trade card below shows both. */}
        <div className={`headline-pnl ${pnlClass(unit === 'points' ? trade.pnlPoints : trade.pnlNet)}`}>
          {formatAmount(unit === 'points' ? trade.pnlPoints : trade.pnlNet, unit)}
        </div>
      </div>

      {trade.deleted && (
        <div className="card error">
          This trade no longer exists: later imports regrouped its fills. Its journal entry is shown for reference.
        </div>
      )}

      <div className="detail-grid">
        <section className="card">
          <h2>Trade</h2>
          <dl className="facts">
            <Fact label="Account">{trade.account || <span className="muted">(none)</span>}</Fact>
            <Fact label="Contract">
              {trade.symbol} <span className="muted">(${pointValue}/point)</span>
            </Fact>
            <Fact label="Entry time">{dateTime(trade.entryTime)}</Fact>
            <Fact label="Exit time">{dateTime(trade.exitTime)}</Fact>
            <Fact label="Duration">{formatDuration(trade.durationSec) || '—'}</Fact>
            <Fact label="Avg entry">{formatPrice(trade.avgEntry)}</Fact>
            <Fact label="Avg exit">{formatPrice(trade.avgExit) || '—'}</Fact>
            <Fact label="Contracts">{trade.totalQty}</Fact>
            <Fact label="Max position">{trade.maxPosition}</Fact>
            <Fact label="Fills">{trade.fillCount}</Fact>
            <Fact label="P&L (points)">
              <span className={pnlClass(trade.pnlPoints)}>{formatPrice(trade.pnlPoints) || '—'}</span>
            </Fact>
            <Fact label="Gross P&L">
              <span className={pnlClass(trade.pnlGross)}>{formatMoney(trade.pnlGross) || '—'}</span>
            </Fact>
            <Fact label="Fees">
              {formatMoney(trade.fees)}
              {trade.feesEstimated && <span className="muted"> (includes default fee)</span>}
            </Fact>
            <Fact label="Net P&L">
              <strong className={pnlClass(trade.pnlNet)}>{formatMoney(trade.pnlNet) || '—'}</strong>
            </Fact>
          </dl>
        </section>

        <section className="card stack">
          <h2>Journal</h2>

          <div className="field-grid">
            <label>
              Setup
              <QuickAddSelect
                // Archived setups are hidden, except the one this trade already uses.
                options={data.setups
                  .filter((x) => !x.archived || x.id === journal.setupId)
                  .map((x) => ({ value: x.id, label: x.archived ? `${x.name} (archived)` : x.name }))}
                value={journal.setupId}
                onChange={(setupId) => save({ setupId })}
                onCreate={(name) => createNamed(db, 'setups', name)}
                newLabel="+ New setup…"
              />
            </label>
            <div>
              <div className="field-label">Grade</div>
              <GradePicker grades={data.grades} value={journal.gradeId} onChange={(gradeId) => save({ gradeId })} />
            </div>
          </div>

          <div className="field-grid">
            <label>
              Initial stop
              <NumberField value={journal.stopPrice} onSave={(v) => save({ stopPrice: v })} placeholder="price" />
            </label>
            <div>
              <div className="field-label">R</div>
              <div className={pnlClass(r)}>{formatR(r) || <span className="muted">set a stop</span>}</div>
            </div>

            <label>
              MAE (points)
              <NumberField
                value={journal.maePoints}
                min={0}
                onSave={(v) => setManualExcursion(db, trade.id, { maePoints: v })}
                placeholder="adverse"
              />
            </label>
            <div>
              <div className="field-label">MAE ($)</div>
              <div>{formatMoney(excursionDollars(journal.maePoints, trade, pointValue)) || '—'}</div>
            </div>

            <label>
              MFE (points)
              <NumberField
                value={journal.mfePoints}
                min={0}
                onSave={(v) => setManualExcursion(db, trade.id, { mfePoints: v })}
                placeholder="favorable"
              />
            </label>
            <div>
              <div className="field-label">MFE ($)</div>
              <div>{formatMoney(excursionDollars(journal.mfePoints, trade, pointValue)) || '—'}</div>
            </div>
          </div>
          <label className="stack-tight">
            Tags
            <TagInput value={journal.tagIds} onChange={(tagIds) => save({ tagIds })} />
          </label>

          <p className="muted small">
            MAE/MFE are measured per contract from the average entry price
            {journal.excursionSource && <> · source: {journal.excursionSource === 'bars' ? 'computed (1-min bars)' : 'manual'}</>}
            .
            {journal.excursionSource === 'bars' &&
              ' 1-minute bars approximate the true extremes (the entry and exit minutes include prices from before entry and after exit). Typing a value makes it manual.'}
          </p>

          <label className="stack-tight">
            Notes
            <AutoSaveTextarea value={journal.notes} onSave={(notes) => save({ notes })} placeholder="What happened? What did you see?" />
          </label>
        </section>
      </div>

      <section className="card">
        <h2>Levels on {formatDate(trade.tradingDate)}</h2>
        <p className="muted small">Tick the level(s) this trade was taken at. Levels belong to the day, so they are shared by all its trades.</p>
        <DayLevelsEditor
          date={trade.tradingDate}
          selection={{
            selectedIds: journal.levelIds,
            onChange: (levelIds) => save({ levelIds }),
          }}
        />
      </section>

      <section className="card">
        <h2>Screenshots</h2>
        <ScreenshotsEditor
          owner={{ tradeId: trade.id }}
          fileNameHint={`${trade.tradingDate} ${formatInZone(trade.entryTime, tz, 'HH.mm')} ${trade.symbol} ${trade.direction}`}
        />
      </section>

      <section>
        <h2>Fills</h2>
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Side</th>
                <th>Role</th>
                <th className="num">Qty</th>
                <th className="num">Price</th>
                <th className="num">Position after</th>
                <th className="num">Commission</th>
                <th>Fill ID</th>
                <th>Order ID</th>
              </tr>
            </thead>
            <tbody>
              {fills.map(({ fill, qty, role, positionAfter }) => (
                <tr key={`${fill.id}-${role}`}>
                  <td>{formatInZone(fill.time, tz, 'MM/dd HH:mm:ss.SSS')}</td>
                  <td className={fill.side === 'buy' ? 'dir-long' : 'dir-short'}>{fill.side === 'buy' ? 'Buy' : 'Sell'}</td>
                  <td>{role === 'entry' ? 'Entry' : 'Exit'}</td>
                  <td className="num">
                    {qty}
                    {qty !== fill.qty && <span className="muted"> of {fill.qty}</span>}
                  </td>
                  <td className="num">{formatPrice(fill.price)}</td>
                  <td className="num">{positionAfter}</td>
                  <td className="num">
                    {fill.commission === null ? <span className="muted">default</span> : formatMoney(fill.commission)}
                  </td>
                  <td className="muted">{fill.externalId}</td>
                  <td className="muted">{fill.orderId}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {fills.some((f) => f.qty !== f.fill.qty) && (
          <p className="muted small">
            "x of y": this fill reversed the position, so only part of it belongs to this trade (its commission is split the same
            way).
          </p>
        )}
      </section>

      <p className="muted small">
        <Link to={`/days/${trade.tradingDate}`}>Day view: {formatDate(trade.tradingDate)}</Link>
      </p>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  );
}
