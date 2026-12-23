/**
 * How to use the journal, for someone opening it for the first time: the routine, then each
 * part of the app in the order you'd use it. Links open the pages it talks about.
 * Keep it in step with the README's "Using the journal" when features change.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router';

const SECTIONS: { id: string; title: string }[] = [
  { id: 'routine', title: 'The routine' },
  { id: 'import', title: 'Get your trades in' },
  { id: 'trade', title: 'Journal a trade' },
  { id: 'day', title: 'Journal a day' },
  { id: 'review', title: 'Review' },
  { id: 'mae-mfe', title: 'MAE and MFE from price bars' },
  { id: 'expenses', title: 'Expenses' },
  { id: 'around', title: 'Finding your way around' },
  { id: 'settings', title: 'Settings' },
  { id: 'data', title: 'Your data: backups and sync' },
];

export default function HelpPage() {
  return (
    <div className="stack help-page">
      <h1>How to use the journal</h1>
      <p className="muted">
        Everything you enter stays in this browser, on this computer, unless you turn on Google Drive sync. There is no account to
        create and no server.
      </p>

      <nav className="card help-contents" aria-label="Contents">
        <strong>Contents</strong>
        <ol>
          {SECTIONS.map((s) => (
            <li key={s.id}>
              {/* A button, not an #anchor link: the app's routes live in the # part of the address. */}
              <button type="button" className="link" onClick={() => document.getElementById(s.id)?.scrollIntoView({ behavior: 'smooth' })}>
                {s.title}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <Section id="routine">
        <ol>
          <li>
            <strong>Before the session:</strong> open <Link to="/dashboard">Dashboard</Link>. Under <em>Today's journal</em>, tick your day
            checklist, set a loss limit and profit target, and write your plan.
          </li>
          <li>
            <strong>After the session:</strong> <Link to="/import">import your fills</Link> from your broker (or{' '}
            <Link to="/trades/new">log a trade by hand</Link>).
          </li>
          <li>
            <strong>Journal each trade:</strong> open <Link to="/trades?review=unreviewed">To review</Link>, click a trade, fill in its
            playbook checklist, grade, stop, tags and notes, then tick <em>Reviewed</em>.
          </li>
          <li>
            <strong>Close the day:</strong> add day tags and notes to the day, and tick it <em>Reviewed</em>.
          </li>
          <li>
            <strong>Each week:</strong> look at <Link to="/stats">Trade stats</Link> and <Link to="/days/stats">Day stats</Link> for what
            works and what costs you, and export a backup or sync.
          </li>
        </ol>
      </Section>

      <Section id="import">
        <p>
          Drop your broker's CSV files on <Link to="/import">Import → Fills</Link>. You can drop several at once, from different brokers:
          the app recognises each one.
        </p>
        <ul>
          <li>
            <strong>Tradovate:</strong> export the <em>Fills</em> report as CSV.
          </li>
          <li>
            <strong>Interactive Brokers:</strong> in Client Portal, create an <em>Activity Flex Query</em> with the <em>Trades</em> section
            at the <em>Execution</em> level, format CSV, and run it for the dates you want. Only futures are imported.
          </li>
          <li>
            <strong>TradingView Paper Trading:</strong> in the Trading Panel, open <em>History</em> and export it. Set TradingView's chart
            timezone to the journal's first, because the file has no timezone.
          </li>
        </ul>
        <p>
          Importing the same file twice, or overlapping dates, is safe: fills the journal already has are skipped. Fills are grouped into
          trades automatically: a trade runs from flat to flat on one account and contract, so scale-ins and partial exits stay in one
          trade. A position still open at the end of the file shows as an open trade until later fills close it.
        </p>
        <p>
          <strong>No file?</strong> Use <Link to="/trades/new">Trades → Log a trade</Link>: account, contract, long or short, size, and the
          entry and exit times and prices. You can fill in the review right there or later.
        </p>
      </Section>

      <Section id="trade">
        <p>Click a trade in any list to open its page. Everything saves as you go.</p>
        <ul>
          <li>
            <strong>Playbook:</strong> the setup you traded. Its checklist appears under it: tick what this trade met. A reviewed trade with
            every item ticked <em>followed its playbook</em>; otherwise the page says what was skipped.
          </li>
          <li>
            <strong>Grade:</strong> how well you executed, A+ to F.
          </li>
          <li>
            <strong>Initial stop:</strong> type the stop <em>price</em> (e.g. 21490.25), not a distance. The page then shows your risk and
            the trade's result in R (how many times your risk it made or lost).
          </li>
          <li>
            <strong>MAE / MFE:</strong> how far the trade went against you and in your favour, in <em>points per contract</em> from your
            average entry (e.g. 4.5). Or let the app work them out from price bars (see below).
          </li>
          <li>
            <strong>Tags:</strong> type to find or create one. Write <code>category: name</code> to group them, e.g.{' '}
            <code>emotion: FOMO</code>. A trade also gets its day's tags, shown faded.
          </li>
          <li>
            <strong>Levels:</strong> the key levels you traded at (IBH, gVWAP, pdPOC…), shown in their group's colour. A level you've
            deleted from your list stays on the trades that had it, struck through, until you remove it.
          </li>
          <li>
            <strong>Notes</strong> and <strong>screenshots:</strong> paste a TradingView snapshot link (camera icon → <em>Copy link</em>) or
            any image link. With Google Drive connected you can also upload or paste an image.
          </li>
          <li>
            <strong>Reviewed:</strong> tick it when you're done. To review lists the trades you haven't ticked yet.
          </li>
        </ul>
      </Section>

      <Section id="day">
        <p>
          Each trading day has its own page: open it from <Link to="/days">Days</Link> (a month calendar, or a list), from a trade's date,
          or as <em>Today's journal</em> on the Dashboard. It has:
        </p>
        <ul>
          <li>your <strong>day checklist</strong> (your routine, set in Settings);</li>
          <li>a <strong>loss limit</strong> and <strong>profit target</strong>, so you can see whether you stopped where you planned;</li>
          <li>
            <strong>day tags</strong> such as <em>sleep: bad</em> or <em>gex: negative</em>. Every trade of the day has them too, so you
            can filter trades by them and see how you trade on those days;
          </li>
          <li>
            <strong>notes</strong> (<em>Insert template</em> adds Plan / Execution / Lessons headings), <strong>screenshots</strong>, the
            day's trades, and <em>Reviewed</em>.
          </li>
        </ul>
      </Section>

      <Section id="review">
        <ul>
          <li>
            <strong>
              <Link to="/dashboard">Dashboard</Link>:
            </strong>{' '}
            today, this week and this month, the month after expenses, what's left to review, your last trading days, and a reminder of
            your biggest leaks.
          </li>
          <li>
            <strong>
              <Link to="/trades">All trades</Link>:
            </strong>{' '}
            every trade in one sortable table. Filter by date, your last N trades, entry time (e.g. 09:30 to 10:00, or 17:00 to 08:30 overnight), instrument, direction, playbook, grade, level, tags, winners or losers,
            reviewed and process. Filters stay in the address, so you can bookmark a view. <em>Export CSV</em> downloads the list for a
            spreadsheet.
          </li>
          <li>
            <strong>
              <Link to="/stats">Trade stats</Link>:
            </strong>{' '}
            P&L, win rate, payoff and expectancy, the trader scorecard (your edge in R; trades need a stop), your process numbers,
            highlights, the equity curve, breakdowns by playbook, tag, time of day and more, and scatter plots: pick any two things (MAE and
            P&L, entry time and R…) to see whether they go together, with an optional line of best fit. <em>Choose stats</em> picks
            what's shown.
          </li>
          <li>
            <strong>
              <Link to="/days/stats">Day stats</Link>:
            </strong>{' '}
            green and red days, streaks, P&L by week, month or year, and which day tags show up on
            green and on red days.
          </li>
          <li>
            <strong>AI coach</strong> (in the quick actions button on Trade stats): copies your stats and trades with a coaching prompt, to
            paste into an AI chat. Account names are never included, and nothing is sent anywhere until you paste it.
          </li>
        </ul>
      </Section>

      <Section id="mae-mfe">
        <p>
          Import your fills first. Then, in TradingView, open the contract you traded (e.g. <code>NQZ2026</code>, not the continuous{' '}
          <code>NQ1!</code>), use the chart menu → <em>Export chart data…</em>, and drop the file on{' '}
          <Link to="/import/bars">Import → Price bars (MAE/MFE)</Link>. Smaller bars are more exact: 1-second or 10-second bars are close to
          exact, 1-minute bars are good, 5-minute bars or bigger overstate MAE/MFE. Values you typed yourself are kept unless you choose to
          replace them.
        </p>
      </Section>

      <Section id="expenses">
        <p>
          <Link to="/expenses">Expenses</Link> records what trading costs you outside the trades: subscriptions, market data, platform and
          prop firm fees, courses. Enter each payment. The page totals them by category and by month and shows your trading P&L after
          them. Commissions are already in each trade's net P&L, so don't add them here.
        </p>
      </Section>

      <Section id="around">
        <ul>
          <li>
            <strong>Account</strong> (top bar): pick which accounts every page shows, e.g. only your live account. <em>All</em> shows
            every account.
          </li>
          <li>
            <strong>Points | $</strong> (top bar): points are per contract, before fees, so different sizes and micros compare fairly.
            Dollars are net of fees, for the whole position.
          </li>
          <li>
            <strong>The round + button</strong> (lower right): shortcuts to log a trade, review the next trade, open today's journal,
            import fills or sync. A shortcut you can't use on the current page is greyed out with the reason.
          </li>
          <li>
            <strong>Breadcrumbs</strong> above each page show where it is in the menu, and its buttons open related views with the same
            filters.
          </li>
        </ul>
      </Section>

      <Section id="settings">
        <p>
          <Link to="/settings">Settings</Link> has your timezone and default fee, contract point values, playbooks and their checklists,
          grades, level names and their colours, tags, the day checklist, expense categories, which stats to show, the AI coach prompts,
          and backup and sync. <em>Find a setting…</em> searches them.
        </p>
        <p>
          Each level, playbook, grade, tag and expense category name is used once. Deleting one takes it off the list, but the trades,
          days or expenses that have it keep it, shown as deleted, until you change them. Adding the same name again brings it back.
        </p>
      </Section>

      <Section id="data">
        <ul>
          <li>
            <strong>Back up regularly:</strong> <Link to="/settings/backup-sync">Settings → Backup & sync</Link> →{' '}
            <em>Export all data (JSON)</em> downloads one file with everything. Keep it somewhere safe.{' '}
            <em>Restore from a backup file</em> puts a backup back, after showing what it holds. If you don't use Google Drive sync, the
            Dashboard reminds you when your last backup is more than a week old.
          </li>
          <li>
            <strong>Google Drive sync</strong> (optional) keeps the journal the same on your computers. It syncs only when you click{' '}
            <em>Sync now</em> in the top bar, on that settings page or in the + button. The button is highlighted when this browser has changes to send, or another device has sent
            some. Closing the tab with changes not synced asks you first. Sync when you start on another device, too.
          </li>
          <li>
            <strong>Use Chrome, Edge or Firefox</strong> if you can. Safari may delete a site's data if you don't open it for a week,
            unless you add the journal to the Dock (File → Add to Dock). Clearing your browser's site data deletes the journal, so keep a
            backup.
          </li>
        </ul>
      </Section>
    </div>
  );
}

function Section({ id, children }: { id: string; children: ReactNode }) {
  const title = SECTIONS.find((s) => s.id === id)?.title ?? id;
  return (
    <section id={id} className="card stack-tight help-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
