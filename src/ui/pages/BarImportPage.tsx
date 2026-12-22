/**
 * The Import › Price bars page (/import/bars): compute MAE/MFE from a TradingView chart CSV of any bar size. The bars are used once and not stored.
 * Flow: drop/choose a file → preview (product root, which trades it covers) → Apply.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { applyBarPlan, barSecondsOf, clearBarExcursions, planBarExcursions, type BarApplyResult, type BarPlan } from '../../db/barExcursions';
import { db } from '../../db/schema';
import { barSizeLabel } from '../../domain/excursion';
import { formatInZone } from '../../domain/time';
import { parseTradingViewBars, rootFromTradingViewFileName, type ParsedBar } from '../../import/parseTradingView';
import { useSettings } from '../hooks';
import Breadcrumbs from '../components/Breadcrumbs';

/** Bars bigger than this get a warning: their MAE/MFE can be much larger than the real one. */
const COARSE_SECONDS = 300;

interface Loaded {
  fileName: string;
  bars: ParsedBar[];
  barSeconds: number;
  warnings: string[];
}

export default function BarImportPage() {
  const settings = useSettings();
  const fmt = (iso: string) => formatInZone(iso, settings.displayTimeZone, 'MM/dd/yyyy HH:mm');
  const roots = useLiveQuery(async () => (await db.contractSpecs.toArray()).filter((s) => !s.deleted).map((s) => s.root).sort(), []);

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [root, setRoot] = useState('');
  const [plan, setPlan] = useState<BarPlan | null>(null);
  const [overwriteManual, setOverwriteManual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BarApplyResult | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [cleared, setCleared] = useState<number | null>(null);
  const barValueCount = useLiveQuery(
    async () => (await db.tradeJournals.toArray()).filter((j) => !j.deleted && j.excursionSource === 'bars').length,
    [],
  );

  // Re-plan whenever the file or the chosen root changes.
  useEffect(() => {
    setPlan(null);
    if (!loaded || !root) return;
    let cancelled = false;
    void planBarExcursions(db, root, loaded.bars, loaded.barSeconds).then((p) => !cancelled && setPlan(p));
    return () => {
      cancelled = true;
    };
  }, [loaded, root]);

  async function readFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setResult(null);
    const parsed = parseTradingViewBars(await file.text());
    if (parsed.error) {
      setLoaded(null);
      setError(`${file.name}: ${parsed.error}`);
      return;
    }
    setLoaded({ fileName: file.name, bars: parsed.bars, barSeconds: parsed.barSeconds!, warnings: parsed.warnings });
    setRoot(rootFromTradingViewFileName(file.name) ?? '');
  }

  async function apply() {
    if (!plan) return;
    setBusy(true);
    try {
      setResult(await applyBarPlan(db, plan, { overwriteManual }));
      setLoaded(null); // the bars are discarded
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const manualCount = plan?.covered.filter((c) => c.journal?.excursionSource === 'manual').length ?? 0;
  // Values from smaller bars are more exact and are kept (see applyBarPlan).
  const finerCount = plan?.covered.filter((c) => (barSecondsOf(c.journal) ?? Infinity) < plan.barSeconds).length ?? 0;
  const willUpdate = plan ? plan.covered.length - (overwriteManual ? 0 : manualCount) - finerCount : 0;

  return (
    <section className="stack">
      <Breadcrumbs />
      <h1>MAE/MFE from price bars (TradingView)</h1>
      <p className="muted">
        Import your fills first. Then, in TradingView, open a chart covering those trades and use the chart menu →{' '}
        <strong>Export chart data…</strong> → CSV, and drop it here. Any timeframe works, and the smaller the bars, the more
        exact the result: 1-second or 10-second bars are close to exact, 1-minute bars are good, 5-minute bars or bigger can
        overstate MAE/MFE a lot. MAE/MFE is computed for every trade the bars cover; the bars themselves are not kept. Bars for
        NQ also cover MNQ and NNQ trades (likewise ES/MES, YM/MYM, RTY/M2K, CL/MCL, GC/MGC).
      </p>

      <label
        className={`dropzone small-drop ${dragOver ? 'dragover' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          void readFile(e.dataTransfer.files[0]);
        }}
      >
        <input
          type="file"
          accept=".csv,text/csv"
          hidden
          onChange={(e) => {
            void readFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        Drop a TradingView CSV here, or click to choose
      </label>

      {error && <div className="card error">{error}</div>}

      {loaded && (
        <div className="card stack-tight">
          <strong>{loaded.fileName}</strong>
          <span>
            {loaded.bars.length} {barSizeLabel(loaded.barSeconds)} bars
            {loaded.bars.length > 0 && ` · ${fmt(loaded.bars[0].time)} → ${fmt(loaded.bars[loaded.bars.length - 1].time)}`}
          </span>
          <label className="row">
            Product
            <select value={root} onChange={(e) => setRoot(e.target.value)}>
              <option value="">Choose…</option>
              {root && !roots?.includes(root) && <option value={root}>{root}</option>}
              {roots?.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>

          {loaded.barSeconds > COARSE_SECONDS && (
            <div className="warnings">
              These are {barSizeLabel(loaded.barSeconds)} bars. A bar's high and low include prices from before your entry and
              after your exit, so MAE/MFE from bars this big can be far larger than what your trades saw. Export 1-minute bars or
              smaller if you can.
            </div>
          )}
          {plan && (
            <p>
              Covers <strong>{plan.covered.length}</strong> closed trade{plan.covered.length === 1 ? '' : 's'}
              {manualCount > 0 && ` (${manualCount} with MAE/MFE entered by hand)`}.
              {finerCount > 0 && (
                <span className="muted">
                  {' '}
                  {finerCount} of them already have MAE/MFE from smaller bars, which {finerCount === 1 ? 'is' : 'are'} kept.
                </span>
              )}
              {plan.notCovered > 0 && (
                <span className="muted">
                  {' '}
                  {plan.notCovered} more overlap these bars but start before them, end after them, or cross a break in the data.
                </span>
              )}
            </p>
          )}
          {plan && plan.priceMismatch > 0 && (
            <div className="warnings">
              <strong>
                {plan.priceMismatch} trade{plan.priceMismatch === 1 ? ' was' : 's were'} skipped: the fill prices are not
                inside these bars
              </strong>
              {plan.typicalOffset !== null &&
                ` (the bars are about ${Math.abs(plan.typicalOffset).toFixed(2)} points ${plan.typicalOffset > 0 ? 'above' : 'below'} your fills)`}
              . The bars are most likely for a different contract month. TradingView's continuous symbols (like NQ1!)
              switch to the next month at the roll, so export the specific contract you traded instead, e.g.{' '}
              <strong>NQZ2026</strong> for NQZ6/MNQZ6.
            </div>
          )}
          {manualCount > 0 && (
            <label className="row">
              <input type="checkbox" checked={overwriteManual} onChange={(e) => setOverwriteManual(e.target.checked)} />
              Also replace the values I entered by hand
            </label>
          )}
          {loaded.warnings.length > 0 && (
            <ul className="warnings">
              {loaded.warnings.slice(0, 10).map((w, i) => (
                <li key={i}>{w}</li>
              ))}
              {loaded.warnings.length > 10 && <li>…and {loaded.warnings.length - 10} more</li>}
            </ul>
          )}
          <div className="row">
            <button type="button" disabled={!plan || willUpdate === 0 || busy} onClick={() => void apply()}>
              {busy ? 'Saving…' : `Set MAE/MFE on ${willUpdate} trade${willUpdate === 1 ? '' : 's'}`}
            </button>
            <button type="button" className="link" onClick={() => setLoaded(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {result && (
        <div className="card">
          <div className="stat-grid">
            {(
              [
                ['Trades updated', result.computed],
                ['Kept manual values', result.skippedManual],
                ['Kept values from smaller bars', result.keptFiner],
                ['Overlapping, not covered', result.notCovered],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="stat">
                <div className="stat-value">{value}</div>
                <div className="stat-label">{label}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!!barValueCount && (
        <div className="row">
          <span className="muted small">{barValueCount} trades have MAE/MFE computed from bars.</span>
          <button
            type="button"
            className="link"
            onClick={async () => {
              if (!confirm('Clear all MAE/MFE values computed from bars? Values you entered by hand are kept.')) return;
              setCleared(await clearBarExcursions(db));
            }}
          >
            Clear them
          </button>
          {cleared !== null && <span className="muted small">Cleared {cleared}.</span>}
        </div>
      )}

      <p className="muted small">
        A trade is covered when the bars run from its entry to its exit without a break of more than 30 minutes (TradingView
        leaves out bars in which nothing traded, so short gaps are fine), and its fills traded inside those bars (otherwise
        the bars are for another contract). Bars only approximate the true extremes: a bar's high and low cover the whole bar,
        including the moments before your entry and after your exit, so computed MAE/MFE can be larger than what the trade
        actually experienced. Values from smaller bars are never replaced by values from bigger ones.
      </p>
    </section>
  );
}
