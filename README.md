# Offline Trade Journal

A personal futures trade journal that runs entirely in the browser. There is no server and no account: all data is stored locally in the browser's IndexedDB. It imports futures fills from Tradovate, Interactive Brokers and TradingView Paper Trading, groups them into trades, and lets you journal playbooks, grades, key levels, tags and notes, with stats on top.

## Requirements

- [Node.js](https://nodejs.org) 26, the current LTS (includes `npm`). The version is in `.nvmrc`; the deploy uses the same one.

## Getting started

```bash
npm install        # once, to install dependencies
npm run dev        # start the app at http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | Development server with live reload |
| `npm test` | Run the unit tests once (`npm run test:watch` re-runs on save) |
| `npm run typecheck` | Check TypeScript types |
| `npm run build` | Type check and build the static site into `dist/` |
| `npm run preview` | Serve the built `dist/` locally |

## Using the journal

The same guide, shorter, is in the app under **Help** (last item in the menu). It links to each page it mentions. When a feature changes, update both.

### 1. Import trades from Tradovate, Interactive Brokers or TradingView

Drop CSV files on the **Import** page. You can drop several at once, from any of them: the app tells them apart by their columns.

- **Tradovate:** export the **Fills** report as CSV.
- **Interactive Brokers:** in Client Portal, go to *Performance & Reports → Flex Queries* and create an **Activity Flex Query** with the **Trades** section at the **Execution** level (select all fields), format **CSV**. Run it for the dates you want and drop the file.
  - Only futures are imported. Stock and option rows are skipped, and the summary says how many.
  - Times are read as US Eastern, IBKR's default for Flex reports.
  - Commissions include IBKR's exchange and regulatory fees.
  - A product the app doesn't know yet gets its point value from IBKR's Multiplier column. Check its tick size in Settings → Contracts.
  - **Book trades at price 0** (IBKR removing a position outside the market, e.g. a paper-account reset) are skipped with a warning, because importing them would invent a huge loss. If one closed a position, that trade shows as open; delete it on its page if it no longer applies.
- **TradingView Paper Trading:** in the Trading Panel, open **History** and export it as CSV.
  - Only futures are imported. Stock and crypto rows are skipped, and the summary says how many.
  - The file has no timezone and no seconds. Times are read in the app's display timezone, so set TradingView's chart timezone to the same one before exporting. Fills in the same minute are kept in TradingView's trade order.
  - There is no account column: fills go to the account **TradingView Paper** unless you set one.
  - TradingView lists one entry and one exit row per trade, with scale-ins already averaged, so a trade shows 2 fills here even if you scaled in.
  - Each trade's commission is split between its entry and exit. Point values come from the file (Size value ÷ price × quantity).
  - Continuous contracts keep TradingView's name (`MNQ1!`); dated ones look like `NQZ2026`. Both count as their product (MNQ, NQ).
  - P&L can differ from TradingView's by a few cents on multi-contract trades, because TradingView rounds the averaged prices in the export.
- Re-importing the same file or overlapping date ranges is safe: fills are matched by the broker's own ID (Tradovate's fill ID, IBKR's TradeID, TradingView's Order ID and trade number), and duplicates are skipped.
- The account comes from the file's Account column (TradingView has none). You can also type an account or leave it blank.
- Times are stored in UTC. The import summary shows the timezone offset detected in the export (e.g. `UTC-6`).
- If you drop the wrong report (a Tradovate Performance, Orders or Position History report, or an IBKR Activity Statement), the app says which one to export instead.

**Logging a trade by hand:** for a trade you can't import, use **+ Log a trade** on the Trades page. Required: the account, the contract (`MNQZ6`, or just `MNQ`), long or short, contracts, and the entry and exit (date, time and average price, in your display timezone). The total commission is optional (blank uses the default fee). Below that, an optional **Review** section has the same fields as the trade's page: playbook and its checklist, grade, initial stop (a price), MAE and MFE (points), tags, levels, notes, screenshots and *Reviewed*; anything left out can be added on the trade's page later. Screenshots wait in the form until you save: links are attached and images uploaded to Google Drive only then, so a form you abandon leaves nothing in Drive. The form shows the P&L as you type. The trade is saved as an entry fill and an exit fill, so it is grouped, priced, synced, journaled and deleted exactly like an imported one, and its page opens when it's saved. One entry and one exit only: no scale-ins. A trade that overlaps another on the same account and contract is refused, because the two would merge into one position.

### 2. How fills become trades

A trade runs from flat → position → flat, per account and contract.

- Scaling in and partial exits stay in one trade.
- A fill that reverses the position (long 2 → sell 5 → short 3) closes one trade and opens the next. Its quantity and commission are split between the two.
- A position still open at the end of the data is an **open** trade. It is completed when later fills are imported.

### 3. Journal each trade

On a trade's page:

- **Playbook:** pick from your list, or create one with "+ New playbook…". The playbook's description and **checklist** show under it: tick the items this trade met. Changing a trade's playbook clears its ticks (after asking). *Edit playbook* opens it in Settings.
- **Process:** once you tick *Reviewed*, the trade is rated. It **followed its playbook** when it has one and every checklist item is ticked; otherwise it **didn't** (the line under the checklist says which items were missed). A playbook with an empty checklist leaves its trades unrated. The trade is judged against the checklist as it was when you last ticked or reviewed it, so adding an item to a playbook later doesn't change old trades.
- **Grade:** one click, A+ to F. The scale is editable in Settings.
- **Levels:** the key levels the trade was taken at (PDH, VWAP, POC…), picked on the trade's page like tags and shown in their group's color; *+ New level name…* adds one. Level names and their groups are managed in Settings → Level names.
- **Tags:** type to search or create. Use `category: name` for categorized tags (`mistake: chased`, `emotion: FOMO`). A trade also has its day's **day tags** (set in the day journal): they show faded next to its own tags and are changed on the day.
- **Notes**, **initial stop** as a **price** (e.g. 21490.25, not "10 points"), and **MAE / MFE** in **points** per contract from the average entry (e.g. 4.5), not prices. Next to the stop, the page shows the risk it set (points, and dollars for the whole position) and the P&L in R (net P&L ÷ risk). It warns when the stop looks like a distance or is on the wrong side of the entry.
- **Screenshots:** see below.

Edits save automatically.

#### Screenshots

Trades and days can have screenshots. The journal stores only a **link**, not the image. There are two ways to add one:

- **Paste a link**, with an optional caption:
  - **TradingView snapshot**: use the camera icon → *Copy link*, which gives `https://www.tradingview.com/x/…/`. A preview is shown.
  - **Google Drive file**: use *Share* → *Copy link*. Files you upload from the app (see below) always preview while Drive is connected. For other Drive files, the preview shows only if the file is shared as **"Anyone with the link"**.
  - **Any other web link**: links ending in `.png`, `.jpg`, `.gif` or `.webp` show a preview, and other links are shown as plain links.
- **Upload an image** when [Google Drive is connected](#google-drive-sync-and-screenshot-uploads): click *Upload image…*, drop an image on the Screenshots card, or paste one with Ctrl/Cmd+V, for example straight after a screen capture. The image goes to the **Trade Journal Screenshots** folder in your Drive and stays private.

Click a preview to open the original in a new tab. Removing a screenshot from the journal does not delete the file from Drive.

### 4. MAE / MFE from TradingView bars (optional)

Import your fills first. Then, in TradingView, export a chart of the contract you traded (chart menu → *Export chart data…*) and drop the CSV on **Import › Price bars (MAE/MFE)**.

- **Any timeframe works; smaller bars are more exact.** The app reads the bar size from the file. 1-second or 10-second bars (TradingView Premium) are close to exact, because your Tradovate fills are timed to the millisecond. 1-minute bars are good. 5-minute bars or bigger can overstate MAE/MFE a lot, and the import warns about them.
- **Smaller bars win.** Values from smaller bars are never replaced by values from bigger ones, so you can import 1-minute bars for everything and 10-second bars for the sessions you care about, in any order. The trade page shows which bar size a value came from.
- **Skipped bars are fine.** TradingView leaves out bars in which nothing traded (common on second charts). A trade is covered when the bars run from its entry to its exit without a break longer than 30 minutes, like the daily close.

- **Use the specific contract**, e.g. `NQZ2026`, not the continuous `NQ1!`. After the roll, `NQ1!` shows the next month's prices, and the import will warn that your fills are outside the bars.
- **One file can cover several products.** NQ bars also cover MNQ and NNQ trades, and the same goes for ES/MES, YM/MYM, RTY/M2K, CL/MCL and GC/MGC.
- **The bars are used once and not stored.**
- **Values you typed by hand are kept** unless you choose to replace them.
- **Values are approximate.** A bar's high and low cover the whole bar, including the moments before your entry and after your exit, so computed values can be larger than what the trade actually experienced. The smaller the bars, the smaller that error.

**Export CSV** (on All trades and To review): downloads the trades in the list as a CSV file for a spreadsheet: the current filters, the accounts picked in the top bar and the list's sort order. Each row has the account, contract, direction, size, entry and exit (times in your display timezone), P&L in points and dollars, fees, stop, R, MAE/MFE in points and dollars, playbook, process, grade, tags, day tags (a column of their own), levels, Reviewed and notes. Text that a spreadsheet would treat as a formula (starting with =, +, - or @) gets a leading apostrophe so it shows as typed.

### 5. Review

- **Dashboard** (the start page) shows:
  - P&L for today, this week (weeks start on Sunday) and this month, this month's net P&L **after expenses** (in dollars; click it for the Expenses page), and how many trades and days still need reviewing.
  - **Today's journal:** today's day journal entry, the same as on today's Day page (see Days below), and today's trades under it once you have some. *Insert template* adds Plan / Execution / Lessons headings to the notes (also on the Day page). Above it, **Watch out today** reminds you of your biggest leaks from the Trade stats highlights, such as your worst hour or the tag most linked to losses (and your worst weekday, on that weekday).
  - **Trader scorecard** for the last 30 days (see Trade stats; without the streak table), with a link to Trade stats for those days.
  - **To review:** the days and trades you haven't reviewed yet, grouped by day, newest first.
  - **Recent trading days:** the last 10 days you traded, colored by P&L like the month calendar, with ✓ on reviewed days.
  - **Accounts:** each account's P&L, only when you have more than one. It always lists every account, whatever the account switch shows. Click an account to show only that account everywhere; click it again to show all.
  - When you last imported, synced and backed up, in one line at the bottom. It turns into a warning when something needs doing (no recent backup while not syncing, or a Drive sync problem).
- **Reviewed:** tick the *Reviewed* box at the top of a trade's journal or a day's journal. That is the only place to change it. Reviewed trades get a ✓ in the trades list and on the day page, and reviewed days get a ✓ in the Days list and the month calendar. The trades list can filter by *Not reviewed*; the account switch in the top bar picks the accounts.

- **Breadcrumbs** at the top of a trade, a day and Day stats (for example *Days › December 2026 › Thu 12/10/26*) lead back up. *Trades* and *Days* return to the list as you left it (filters, sort, month), within the same browser tab.
- **Trades:** a sortable table with filters for date, **last N trades** (only your N most recent trades by entry time among those matching the other filters, e.g. your last 50 NQ trades; Trade stats then counts the closed ones), **entry time** (time of day in your display timezone: from *From*, up to but not including *To*, so 09:30 to 10:00 is the first half hour; a From later than To runs past midnight, e.g. 17:00 to 08:30 for the overnight session), **instrument**, direction, playbook, grade, level, tags (trade tags and day tags, any/all: a day tag picks every trade of the days that have it), winners/losers, reviewed and **process** (followed playbook, didn't, not rated yet), with a *Process* column (hover ✗ for what was skipped). Filters live in the URL, so the browser's Back button and bookmarks keep them. The list always holds every matching trade, with no pages; to stay fast with thousands of trades, a long list draws only the rows near the screen as you scroll (the browser's *Find in page* therefore only finds trades near what's on screen). An **instrument** combines all sizes and expiries of a product: NQ, MNQ and NNQ are all *NQ* (likewise ES/MES, YM/MYM, RTY/M2K, CL/MCL, GC/MGC). The Instrument column still shows the exact contract you traded, such as MNQZ6.
- **Days:** each day's P&L as a **month calendar** (the default) with a total per week and for the month, or as a list. Each day has a page with its **day journal entry**, one card with:
  - **Day P&L against your limits:** type a **loss limit** and a **profit target** for the day, in dollars net of fees (each day has its own; leave them empty if you don't use them). The day's net $ P&L is shown against both, with a bar for each, and a warning when you are close to the loss limit (80% used), past it, or at the target.
  - The **day checklist** (edited in Settings), with a count of items ticked.
  - Above the day's trades: on how many of its rated trades you followed the playbook, with a link to the ones you didn't.
  - **Day tags** and **notes**, with *Insert template* for Plan / Execution / Lessons headings, and the *Reviewed* box.
  - **Screenshots.**

  Below the entry are the day's **trades**: the trades list filtered to that date, sortable by any column (in time order to start), with *Open in All trades* for the same list on the Trades page (with **Export CSV**). Each trade keeps its own journal on its page.

  Above the calendar, one line sums up all your trading days: green and red days, the average day, the longest green and red streaks and the current one.

  **Day stats** (menu: Stats › Day stats, or *Open in Day stats* in the Days summary): statistics per trading day (a day with at least one closed trade; green when its trades add up to a profit, red for a loss, flat at 0), filtered by date, account, instrument and **day tags** (match any or all). Filters that pick trades within a day (last N trades, entry time, direction, winners/losers, reviewed, playbook, grade, level, trade tags) are left out: a day counts all its trades. The tags filter is shared with Trade stats and the trades list, so day tags picked here carry over to them (and trade tags picked there are ignored here).
  - Trading days, share of green days, the average day (and average green and red day), best and worst day, the **longest green streak** and **longest red streak** (with their dates), and the current streak. Streaks count trading days only: a weekend or a day off doesn't break one, a flat day does.
  - **Over time:** net P&L per **week**, **month** (the default) or **year**, as a column chart and a table with days, green and red days, average, best and worst day. Click a column or row to see its trades.
  - **Tags on green and red days**, for all tags or one tag group: for each tag, on how many green and red days it appears, the share of all green days and of all red days that have it, and the net P&L of those days, plus the tags most tilted toward green days and toward red days (with 3+ days). A day has a tag when its day journal or any of its trades has it.
  - To keep the page short, the two tables start folded: open them with *Show as a table* (Over time) and *All tags as a table* (Tags).
- **Trade stats:** statistics per trade. Everything is for the current filter. On a wide screen the filters sit in a sidebar on the left; on a narrow one they are above the stats. A label next to the title says whether amounts are points (per contract, before fees) or dollars (net of fees). Every stat has an **ⓘ** button: hover or tap it for a short explanation and the formula. The page reads top to bottom:
  - **How am I doing?** Net P&L, win rate, **payoff** (average win next to average loss, and the win rate you need to break even with it), expectancy with profit factor, and max drawdown. Then the **Trader scorecard** and **Expectancy after a streak** (see below). Then **Highlights**: your best and worst playbook, tag, hour and weekday, and the tag found far more on losing trades than on winners. Only groups with at least 10 closed trades count. Then the **equity curve** (running P&L, one step per trade, max drawdown shaded; click a point to open that trade).
  - **Did you follow your playbook?** (see *Process* above; only reviewed trades count)
    - **Good and bad trades:** your **process rate** (share of rated trades that followed the playbook), the expectancy when you followed it and when you didn't, and what following pays per trade. Then a 2×2 grid: **good wins**, **good losses** (the cost of doing business), **bad wins** (luck rewarding a habit) and **bad losses**, each with trades, share, net and average. Click a box for its trades.
    - **What you skip, and what it costs:** each checklist item by how often you skipped it, with the P&L of those trades. "No playbook chosen" counts reviewed trades without one.
    - **By playbook:** how often you follow each playbook and what it makes when you do and don't, with a verdict (5+ rated trades): *Loses even when followed* (fix the playbook), *Often not followed* (under 70%: fix discipline) or *On track*.
    - **Process rate per week**, with a dashed line at 70%. Click a week for its trades.
  - **Where your P&L comes from:** pie cards, then breakdown tabs.
    - The pie cards: hover a slice (or its legend row) for the stats of those trades, click to keep them shown, and use *View these trades* to open them.
    - **Tags:** a pie for **all tags** (groups inside, tags outside) or **one tag group**, with each slice split into long and short. Add as many as you like with *+ Add tag breakdown*, set each to a group, or remove it with ×. A trade with several tags counts once under each. Small tags in a group are combined into "N other tags", and tags that share a color get lighter shades of it.
    - **Long vs short:** stats of each side and the tags used most on it.
    - **Winners vs losers** (and breakeven): what each group has in common (its most used tags and its long/short split), with its count, total and average.
    - **Breakdown tabs:** playbook, grade, time of day (with a chart), day of week, trade duration, instrument and position size. Each table shows trades, win rate, net P&L (with a bar) and expectancy; hover a row for average win and loss, profit factor and average R. Click a playbook, grade or instrument row to see those trades.
  - **Scatter plots:** one dot per closed trade, to see whether two things go together (does a bigger MAE mean a worse result? do later entries do worse?). On each card pick what goes **Across** and **Up**: P&L, R multiple, MAE, MFE, initial risk (from the stop), contracts, time in trade, entry time of day, date or fees; ⇄ swaps them. P&L, MAE, MFE and risk follow the Points | $ switch. Hover a dot for the trade, click it to open it. Optionally draw the **line of best fit** (least squares), alone or with bands at ±1 SD, or ±1 and ±2 SD (the standard deviation of the dots above and below the line). Under the chart, the fit in words: how much the vertical value changes on average per step across, the correlation *r* and R², and what the bands cover. Trades missing a value (no stop, so no R or risk; no MAE) are left out and counted. Add as many as you like with *+ Add scatter plot*, or remove one with ×; new users start with MAE across and P&L up.
  - **Consistency and risk:** **longest streaks** (most winning trades in a row and most losing trades in a row, plus the current one), max run-up, average R, Sharpe, Sortino and Calmar ratios, and **Trades by P&L**, a histogram of how many trades fell in each $10 range (1 point in Points mode), with an adjustable range size. When a few huge wins or losses would stretch the chart to hundreds of ranges, the most extreme 2% at each end are grouped into one bar at each end.
    The Sharpe, Sortino and Calmar ratios use daily P&L rather than percentage returns, because the app doesn't know your account size. They are annualized with 252 trading days and a risk-free rate of 0. Use them to compare your own periods and playbooks, not to compare with a fund.
  - **✦ AI coach** (in the quick actions button, lower right corner): lists your coach prompts. Pick one to copy it together with the trades on the page (the current filters) as one document, then paste it into Claude or another AI chat; **↓** downloads it as a Markdown file instead. The document has the prompt, then the summary, trader scorecard (with the streak table), highlights, your process numbers (grid, most skipped items, per playbook), breakdowns (playbook, grade, tag, hour, weekday, direction, instrument, holding time, size), your recent trading days with loss limits and day tags, and your recent trades. *Include* lets you leave out journal notes or the list of trades, and choose how many trades to list. Account names are never included, and nothing is sent anywhere until you paste or upload it.
  - **Choose stats** (in the sidebar, or Settings → Trade stats page): tick what to show. New users see the summary, highlights, equity curve, tag pies, scatter plots and the playbook and time-of-day tabs; *Reset to defaults* goes back to that. The choice syncs with your other devices.
  - **Trader scorecard**: your edge measured in R, how many times your initial risk a trade made or lost. Only closed trades with a **stop price** count, because R needs the risk (the card says how many of your trades that is). It follows the page's filters; the Points | $ switch doesn't change it.
    - **Net expectancy**: the average R per trade, after fees, with the average win and loss in R.
    - **Win rate vs break-even**: your win rate next to the win rate your payoff needs to break even, 1 ÷ (1 + average win R ÷ |average loss R|). The bar shows the win rate, the tick the break-even.
    - **Winners: MFE vs realized**: how far winners ran in your favor (MFE in R) next to the R you kept, and the share kept.
    - **Winners: average MAE**: how far winners went against you first, in R.
    - **Losers: average MFE**: how far losers went your way before turning, in R.

    MAE and MFE in R are their points ÷ the risk in points (|entry − stop|). They need price bars or values entered on the trade; each line says how many trades it is from.
  - **Expectancy after a streak**: a table of the next trade's trade count, win rate and expectancy in R after a win, 2 wins in a row, a loss and 2 losses in a row, next to all trades. The previous trades are all closed trades in the filter, by entry time and across days (with or without a stop); "after 2 wins" includes longer streaks, and a breakeven trade ends a streak. Rows under 5 trades are greyed out. It can be hidden on its own under *Choose stats*.

**Deleting:**
- **A trade:** use *Delete trade…* at the bottom of its page. This deletes its fills, journal entry and screenshot links. If a fill reversed the position, it belongs to two trades, so both are deleted together. Importing a file that contains those fills again brings the trade back, without its old journal entry.
- **A day:** use *Delete day…* on the day page. This deletes its notes, day tags and screenshot links. You can tick an option to delete the day's trades too.
- **Everything:** see Settings → Danger zone.

The **Account** switch in the top bar (right side, next to *Points | $*; always shown) picks which accounts' trades every page shows: Dashboard, trades, days, calendar, both stats pages and the quick actions. *All* (nothing ticked) shows every account. Tick one or more to see, say, only your live account. While some accounts are hidden, the switch is highlighted. The choice is saved on this device only, so each computer or browser can watch its own accounts. Day journal entries (notes, checklist, limits) belong to the date, not an account, so they show whichever accounts are picked.

The **Points | $** switch in the top bar (it starts on $) changes how P&L and MAE/MFE are shown and counted:

| | Points (default) | $ |
|---|---|---|
| P&L | Per contract, **before fees** (avg exit − avg entry) | **Net** of fees, whole position |
| MAE / MFE | Points per contract | × point value × contracts |
| Winners / losers | Judged in points | Judged in net dollars |

### 6. Expenses

**Expenses** (in the menu) records what trading costs you outside the trades: subscriptions, market data, platform and broker fees, prop firm fees, courses, hardware… Enter each payment with the date paid, a category, a description and the amount in dollars; *Edit* and *Delete* are on each row. Commissions on trades are already in their net P&L, so don't add them here. Expenses aren't tied to an account.

- **Period:** *This month*, *This year* (the default), *All time*, or your own From / To dates. It's kept in the URL.
- **Totals:** the period's expenses, its trading net P&L (closed trades, after commissions) and what's left **after expenses**. While the account switch picks some accounts, the trading P&L is theirs but every expense still counts.
- **By category** (payments, total, share) and **by month** (trading net, expenses, after expenses).
- **Export CSV:** the period's expenses (date, category, description, amount), e.g. for your taxes.
- **Categories:** it starts with Subscriptions, Market data, Platform & software, Broker fees, Prop firm fees, Education, Hardware and Other. Add one with *+ New category…* when adding an expense; rename or delete them in Settings → Expense categories.

### 7. Settings

Settings has a sidebar of topics grouped into Trading, Journal, Stats and Data; pick one to see and edit just that topic. *Find a setting…* narrows the sidebar by name or by what's inside (try "timezone" or "fee"); Enter opens the first match. Each topic has its own address, such as `/settings/playbooks`.

- **General**
  - **Display timezone** for times, and for which calendar day a trade belongs to (by its entry time).
  - **Default fee per contract**, used only when the export has no commission. It starts at $1.90.
- **Contracts:** point value and tick size per product root. Changing a point value recalculates P&L.
- **Expense categories:** the categories of the Expenses page. Rename, add or delete (see *Deleting* below).
- **Playbooks:** each has a name, a description (when to take it, entry, stop, targets) and a checklist ticked on every trade that uses it. Add, rename, reorder and remove checklist items; items already ticked on past trades stay there. Deleting a playbook takes it off the picker; trades that use it keep it, with its checklist (see *Deleting* below).
- **Level names:** levels by **group**, each group with a color for its levels. It starts with Initial balance (IBH, IBL, IBM, IB1.5, IB-1.5, IB2, IB-2) in red, Globex VWAP (gVWAP, gUB, gLB) in green, RTH VWAP (rthVWAP, rthUB, rthLB) in black, Weekly VWAP (wVWAP, wUB, wLB) in purple, Prior day (pdH, pdL, pdPOC, pdVAH, pdVAL) in gray, Volume profile (POC, VAH, VAL) in blue, Overnight (onH, onL) in amber and GEX (P1, C1) in purple, plus CLVN without a group. Changing a group's color recolors all its levels, and a level moved into a group (or added in it) takes its color; a level can still get a color of its own. Groups are only for colors and play no part in this: each level name is unique across all groups (ignoring case), so adding one that already exists in another group is refused (move it with its group menu instead). Rename or delete a level (see *Deleting* below); on a trade, a deleted level shows dashed and struck through. Rename, add and delete groups (deleting one keeps its levels, without a group). The level picker and the Level filter list levels by group; the Level filter also lists deleted levels that trades still have, under *Deleted from your list*.
- **Deleting** a level, playbook, grade, tag or expense category: nothing is archived. A name is used once (ignoring case) in each list; a tag's name once per kind and category, so *mistake: late* and *late* are different tags. Deleting an item takes it off its list and its picker, but the trades, days or expenses that have it keep it (the delete question says how many) until you change them. On those, pickers show it as *(deleted)*, and deleted tags and levels show struck through, also in stats. The Level, Playbook, Grade and Tags filters list deleted items still in use under *Deleted from your list*. Adding a deleted name again brings the same item back (a playbook with its description and checklist, a grade at the bottom of the scale), so what still has it is on the list again. If two devices each added the same name, the next sync keeps the one added first, on both devices, and moves trades, days and expenses to it.
- **Grades, tags:** grades can be renamed, reordered, added and deleted; tags can be renamed, recolored, merged and deleted (see *Deleting* above). Merging is the way to take a tag off every trade and day: they get the other tag instead. Grades start as A+, A, B+, B, C+, C, F. Tags start with trade tags *emotion* (FOMO, desperate, shame, unstoppable) and *entry* (confirmation, front-run, touch), and day tags *sleep* (good, bad), *open* (apdv, bpdv, ipdv) and *gex* (positive, negative). Renaming or merging a tag updates every trade and day. Tags are listed as **trade tags** and **day tags**: a tag is one or the other, so the same name can exist as both (merging works only within a kind). Categories are shared by both kinds.
- **Day checklist:** the items ticked on each day's journal entry, e.g. your pre-market routine. It starts with seven: Set alarm to stop trading, Check economic calendar, Check news, Mark levels, Write out three scenario plan, Mentally rehearse a good loss, Trade in simulator for opening. Removing an item keeps it on the past days where it was ticked.
- **Storage:** whether the browser granted persistent storage.
- **Backup:** see below.
- **AI coach prompts:** the prompts listed by ✦ AI coach in the quick actions button on Trade stats. Four come built in (Coach review, Find my leaks, Plan next week, Review my notes). Edit them, add your own (a name and what you want the AI to do with your data), reorder or delete them; *Restore built-in prompts* puts the built-in ones back as they were and keeps yours. Prompts sync like other settings.
- **Danger zone:** delete all data in this browser, and optionally in Google Drive and on your other synced devices (see *Google Drive sync* below).

**Quick actions:** the round **+** button in the lower right corner, always shown on every page. Hover it (or tap it) for shortcuts. The list is the same everywhere, so each shortcut stays in its place; one that can't be used on the page you're on is greyed out, with the reason under it:
- **✦ AI coach:** works on Trade stats, with the trades the page's filters show (see above).
- **Log a trade.**
- **Review next trade:** the latest closed trade not marked Reviewed, with how many are left.
- **Today's journal.** Greyed out on the Dashboard, which already shows it.
- **Import fills.**
- **Sync now:** needs Google Drive connected; signs in to Google again first if the sign-in expired.

## Google Drive sync and screenshot uploads

This is optional. When it is on, the journal syncs between browsers and computers through your own Google Drive when you ask it to. You can also upload screenshots to Drive.

### How it works

- **The journal lives in one file in Drive's hidden app folder.** You won't see it in My Drive. It's a backup file, gzip-compressed, so each sync moves roughly a fifth of the data (the app still reads an uncompressed file from an older version, and replaces it with a compressed one on its next upload).
- **What the app can access:** only that hidden folder and the files the app creates itself (the *Trade Journal Screenshots* folder and its images). It cannot see anything else in your Drive.
- **When it syncs: only when you ask.** Each sync moves the whole journal, so it never runs on its own. Click **☁ Sync now** in the top bar, **Sync now** in Settings → Backup & sync, or *Sync now* in the quick actions. Connecting Google Drive also syncs once.
  - The top bar button reads **Sync now** (highlighted) when this browser has changes not in Drive yet, or when another device has synced changes since this one last did, and **Synced** otherwise. That second check runs when the app opens and when you come back to the tab: it reads only the sync file's version number, no data.
  - **Closing the tab** (or reloading it) with changes not synced yet makes the browser ask whether to leave. Choose to stay, then click Sync now. The browser shows its own wording ("Leave site? Changes may not be saved"), and a page can't sync while it closes, so the question is a reminder. Phones often close tabs without asking, so sync before you switch away there.
  - **Start with a sync** on a device you haven't used for a while, so you work on the latest data. If you don't, nothing is lost: the next sync merges both sides.
- **How it merges:** record by record. When the same record was changed on two devices, the most recent change wins. Deletions sync too. Trades themselves aren't synced: each device rebuilds them from the synced fills.
- **Settings that sync:** timezone, default fee, the Points/$ choice and the AI coach prompts. Settings about this browser, such as the last backup date and storage status, are not synced.
- **Sign-in expiry:** Google sign-ins in the browser last about an hour. When yours has run out, *Sync now* first signs you in again right where you are (Google's sign-in window opens; you stay on the page), then syncs. This usually needs no password. The Dashboard reminder has a Reconnect button too.
- **Restoring a backup:** with sync connected, a restored backup is merged with the copy in Drive on your next Sync now.
- **Delete all data** (Settings → Danger zone), with sync connected, works one of two ways:
  - *This browser only:* this browser also disconnects from Drive, because otherwise the next sync would bring the data back. The copy in Drive is kept.
  - *Also in Google Drive:* the data in Drive is replaced by an empty copy with a "wiped" marker. Your other synced browsers and computers see the marker and delete their data on their next sync. A device connecting to Drive for the first time afterwards keeps its data and uploads it. You can also have the *Trade Journal Screenshots* folder moved to the Drive trash, where it can be restored for 30 days.

### One-time setup: a Google OAuth client ID

Google needs to know the app before it lets it access Drive. You create a free "OAuth client" for it once, in your own Google Cloud account:

1. Go to [console.cloud.google.com](https://console.cloud.google.com) and create a project, for example "Trade Journal".
2. Under **APIs & Services → Library**, search for **Google Drive API** and click **Enable**.
3. Open **Google Auth Platform** (the OAuth consent screen) and click **Get started**:
   - Use any app name and your email.
   - For **Audience**, choose **External**.
   - Then, under **Audience → Test users**, add your own Google address.
4. Under **Clients**, click **Create client**:
   - **Application type:** Web application.
   - **Authorized JavaScript origins:** add `http://localhost:5173`. Later, also add your GitHub Pages address, e.g. `https://yourname.github.io`.
   - Redirect URIs are not needed.
5. Copy the **Client ID** (it ends in `.apps.googleusercontent.com`) into the `.env` file at the top of the project, as `VITE_GOOGLE_CLIENT_ID=…`. Restart `npm run dev` after changing it. This repo's `.env` already has one, so you only need these steps if you fork the app.

Then click **Settings → Google Drive → Connect Google Drive**. If the app is built without a client ID, Settings shows a field to paste one instead.

Google will probably warn that it "hasn't verified this app". That's expected for a personal project that is in testing mode: click **Continue**. Then allow both Drive permissions.

A client ID is not a secret: it's visible in the app's code anyway, and Google only accepts sign-ins from the web addresses listed under its Authorized JavaScript origins.

## Your data and backups

Everything lives in this browser, on this computer. Clearing site data, or using a different browser or computer, means starting empty, unless [Google Drive sync](#google-drive-sync-and-screenshot-uploads) is on.

- **Export regularly.** Use Settings → Backup → **Export all data**. It downloads `trade-journal-backup-YYYY-MM-DD.json`. Keep it somewhere safe, such as a cloud drive.
- **Restoring** a backup replaces all current data. The app shows what's in the file and asks for confirmation first, and it refuses files that aren't valid backups or that come from a newer version of the app.
- The app asks the browser for **persistent storage**, so the browser won't clear the data on its own. Settings shows whether the browser agreed.

## Project structure

```
src/
  domain/   Pure TypeScript logic, no React or database; most of the unit tests are here
            grouping.ts (fills → trades), stats.ts, filters.ts, excursion.ts (MAE/MFE),
            contracts.ts (specs, symbol → root), time.ts, types.ts (the data model)
  import/   CSV parsers. Column names are mapped in one place per source:
            tradovateColumns.ts, ibkrColumns.ts, TRADINGVIEW_TRADES_COLUMNS in
            parseTradingViewTrades.ts (paper trades), TRADINGVIEW_COLUMNS in parseTradingView.ts (price bars)
  db/       Dexie (IndexedDB) schema and everything that reads or writes the database,
            including sync.ts (one sync round with Drive; merge rules in domain/syncMerge.ts)
  sync/     Google sign-in, Drive API calls, and running sync when asked (syncManager.ts)
  ui/       React pages and components. JournalDataProvider.tsx loads the trades and the day
            records once for the whole app; pages read them with useJournalData / useDayIndex.
            Each page's code is downloaded the first time it is opened (App.tsx).
samples/    Your own Tradovate, IBKR and TradingView exports for the tests (git-ignored; tests that need them are skipped without them)
```

## Design notes

- **Data model:**
  - **Sync-ready records:** every record has a UUID `id`, `createdAt`, `updatedAt` and a soft-delete `deleted` flag. Google Drive sync merges by `id`, and the later `updatedAt` wins.
  - **Default records** (grades, level names, contract specs) are created with a fixed old timestamp, so a new device's defaults never overwrite your edits when it first syncs.
  - **Deterministic IDs:** imported fills, trades and days get UUIDs derived from their natural key, so importing the same CSV on two devices produces the same IDs.
  - **Computed data and your data are separate:** trades are rebuilt from fills on every import or settings change, and your journal entries are stored separately under the same ID, so they are never overwritten.
- **Schema changes:** the database schema is versioned in `src/db/schema.ts`.
  - Never edit an existing version. Add the next one, with an upgrade step if data needs converting.
  - Version 4 is the first layout kept. Databases from earlier versions (sample data only) are emptied and reseeded once when opened. Backups and Drive sync data from earlier versions are refused: delete the Drive data in Settings → Danger zone and sync again.
  - Version 7 adds level groups, with a group and a color on every level name: a starter level (by name) goes in its starter group, others are ungrouped, and missing starter levels are added.
  - Version 8 replaces archiving levels with deleting them: archived levels become deleted (trades keep them), and of levels sharing a name (any case, any group) the first created is kept, with trades moved to it.
  - Version 9 does the same for playbooks and expense categories (expenses move to the kept category).
  - Version 10 merges duplicate tags (same kind, category and name) and grades the same way, moving trades and days to the kept one.
  - Version 6 adds expenses and expense categories (seeded with the defaults).
  - Version 5 makes every tag a trade tag or a day tag (`src/domain/tagKinds.ts`): a tag used only on days becomes a day tag, any other a trade tag, and a tag used on both trades and days stays a trade tag while its days get a day tag of the same name. Databases, backups and Drive sync data from version 4 on are converted to the current version when opened or read (`src/db/fileUpgrade.ts`).
  - Backups and sync data from a newer version than the app are refused.
- **Broker format changes:** if Tradovate, IBKR or TradingView renames a column, fix it in `src/import/tradovateColumns.ts`, `src/import/ibkrColumns.ts` or `TRADINGVIEW_TRADES_COLUMNS` in `src/import/parseTradingViewTrades.ts`.

## Not built yet

These are out of scope for the MVP:

- Charts
- Hosting

The build is ready for static hosting such as GitHub Pages: it uses relative paths and hash-based URLs.
