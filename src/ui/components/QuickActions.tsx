/**
 * The quick actions button in the lower right corner of every page, always shown. Hovering
 * it (or a tap or Tab on touch screens and keyboards) opens a list of shortcuts above it.
 * The list is the same on every page, so each shortcut stays in its place; one that can't
 * be used here is greyed out, with the reason:
 * - AI coach: the page's own action (only Trade stats has one), which opens a panel;
 * - Log a trade, Import (greyed out on those pages);
 * - Review next trade: the latest closed trade not marked Reviewed (greyed out when none are left);
 * - Today's journal (greyed out on today's page and on the Dashboard, which shows it);
 * - Sync now (needs Google Drive connected and signed in; greyed out while syncing).
 *
 * A page adds its action with usePageQuickAction(); it's removed when the page closes.
 */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { isReviewed } from '../../domain/filters';
import { dateInZone } from '../../domain/time';
import { syncNow } from '../../sync/syncManager';
import { useSyncStatus } from '../../sync/useSyncStatus';
import { useJournalData, useSettings } from '../hooks';

/** A page's own quick action: a button that opens a panel above the quick actions button. */
export interface PageQuickAction {
  icon: string;
  label: string;
  /** The panel's content; `close` closes it. */
  panel: (close: () => void) => ReactNode;
}

// The setter alone, so pages that add an action don't re-render when it changes.
const SetPageActionContext = createContext<(action: PageQuickAction | null) => void>(() => {});

/** Add the page's own quick action for as long as the page is open (null: none yet, e.g. loading). Call on every render. */
export function usePageQuickAction(action: PageQuickAction | null): void {
  const set = useContext(SetPageActionContext);
  useEffect(() => set(action)); // every render: the panel shows the page's latest data
  useEffect(() => () => set(null), [set]);
}

/** Wraps the pages and shows the quick actions button. */
export function QuickActionsProvider({ children }: { children: ReactNode }) {
  const [pageAction, setPageAction] = useState<PageQuickAction | null>(null);
  return (
    <SetPageActionContext.Provider value={setPageAction}>
      {children}
      <QuickActions pageAction={pageAction} />
    </SetPageActionContext.Provider>
  );
}

interface Shortcut {
  key: string;
  icon: string;
  label: string;
  /** A second, quieter line, e.g. how many trades are left. */
  hint?: string;
  to?: string;
  onClick?: () => void;
  /** The page's own action (highlighted). */
  page?: boolean;
  /** Why it can't be used on this page; set = greyed out, with this as its hint. */
  disabled?: string;
}

function QuickActions({ pageAction }: { pageAction: PageQuickAction | null }) {
  const data = useJournalData();
  const settings = useSettings();
  const sync = useSyncStatus();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false); // opened by a tap or click (hover opens it with CSS)
  const [panelOpen, setPanelOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  // A new page: close everything.
  useEffect(() => {
    setOpen(false);
    setPanelOpen(false);
  }, [pathname]);

  // Close on Escape or a click outside.
  useEffect(() => {
    if (!open && !panelOpen) return;
    const close = () => {
      setOpen(false);
      setPanelOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    const onDown = (e: MouseEvent) => wrapRef.current && !wrapRef.current.contains(e.target as Node) && close();
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open, panelOpen]);

  const today = dateInZone(new Date().toISOString(), settings.displayTimeZone);
  const currentTradeId = pathname.match(/^\/trades\/([^/]+)$/)?.[1];
  const unreviewed = (data?.rows ?? [])
    .filter((r) => r.trade.status === 'closed' && !isReviewed(r) && r.trade.id !== currentTradeId)
    .sort((a, b) => b.trade.entryTime.localeCompare(a.trade.entryTime));

  // Nearest the button first (they're shown above it, bottom up): the page's own action,
  // then the shortcuts used most.
  const onToday = pathname === `/days/${today}`;
  const shortcuts: Shortcut[] = [
    pageAction
      ? { key: 'page', icon: pageAction.icon, label: pageAction.label, page: true, onClick: () => setPanelOpen(true) }
      : { key: 'page', icon: '✦', label: 'AI coach', page: true, disabled: 'Open Trade stats to use it' },
    { key: 'log', icon: '✎', label: 'Log a trade', to: '/trades/new', disabled: pathname === '/trades/new' ? "You're logging one" : undefined },
    unreviewed.length > 0
      ? {
          key: 'review',
          icon: '✓',
          label: 'Review next trade',
          hint: `${unreviewed.length} unreviewed${currentTradeId ? ' (besides this one)' : ''}`,
          to: `/trades/${unreviewed[0].trade.id}`,
        }
      : { key: 'review', icon: '✓', label: 'Review next trade', disabled: data ? 'All trades reviewed' : 'Loading…' },
    {
      key: 'today',
      icon: '◷',
      label: "Today's journal",
      to: `/days/${today}`,
      disabled: onToday ? "You're on it" : pathname === '/dashboard' ? 'Shown on the Dashboard' : undefined,
    },
    { key: 'import', icon: '⇪', label: 'Import fills', to: '/import', disabled: pathname === '/import' ? "You're on it" : undefined },
    {
      key: 'sync',
      icon: '↻',
      label: 'Sync now',
      hint: sync.localChanges ? 'Changes not synced yet' : undefined,
      onClick: () => void syncNow(),
      disabled: !sync.connected
        ? 'Connect Google Drive in Settings'
        : sync.needsSignIn
          ? 'Reconnect Google Drive in Settings'
          : sync.syncing
            ? 'Syncing…'
            : undefined,
    },
  ];

  /** Close the list (also the one kept open by keyboard focus), then do it. */
  const run = (s: Shortcut) => {
    setOpen(false);
    (document.activeElement as HTMLElement | null)?.blur();
    if (s.to) navigate(s.to);
    else s.onClick?.();
  };

  const showPanel = panelOpen && pageAction;

  // The button comes first, so Tab goes from it to the nearest item; CSS shows it at the bottom.
  return (
    <div className={`quick-actions ${open ? 'open' : ''} ${showPanel ? 'has-panel' : ''}`} ref={wrapRef}>
      <button
        type="button"
        className="quick-fab"
        aria-label="Quick actions"
        title="Quick actions"
        aria-expanded={open || !!showPanel}
        aria-controls="quick-list"
        onClick={(e) => {
          if (showPanel) return setPanelOpen(false);
          if (open) e.currentTarget.blur(); // a second tap closes it (focus would keep it open)
          setOpen(!open);
        }}
      >
        <span aria-hidden="true">+</span>
      </button>
      {showPanel ? (
        <div className="quick-panel card" role="dialog" aria-label={pageAction.label}>
          <div className="quick-panel-head">
            <strong>{pageAction.label}</strong>
            <button type="button" className="link" title="Close" onClick={() => setPanelOpen(false)}>
              ✕
            </button>
          </div>
          {pageAction.panel(() => setPanelOpen(false))}
        </div>
      ) : (
        <ul className="quick-list" id="quick-list">
          {shortcuts.map((s) => (
            <li key={s.key}>
              {s.disabled ? (
                // Not a disabled <button>: those can't be focused or hovered for the reason.
                <span className={`quick-item disabled ${s.page ? 'page-action' : ''}`} role="link" aria-disabled="true" tabIndex={0} title={s.disabled}>
                  <ItemBody s={s} />
                </span>
              ) : s.to ? (
                <Link
                  to={s.to}
                  className="quick-item"
                  onClick={(e) => {
                    e.preventDefault();
                    run(s);
                  }}
                >
                  <ItemBody s={s} />
                </Link>
              ) : (
                <button type="button" className={`quick-item ${s.page ? 'page-action' : ''}`} onClick={() => run(s)}>
                  <ItemBody s={s} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ItemBody({ s }: { s: Shortcut }) {
  return (
    <>
      <span className="quick-text">
        <span>{s.label}</span>
        {(s.disabled ?? s.hint) && <span className="muted small">{s.disabled ?? s.hint}</span>}
      </span>
      <span className="quick-icon" aria-hidden="true">
        {s.icon}
      </span>
    </>
  );
}
