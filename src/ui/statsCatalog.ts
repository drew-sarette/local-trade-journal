/**
 * Everything the Stats page can show, with a short explanation and formula for each.
 * Used for the ⓘ tooltips, and for the "Stats page" settings where the user picks
 * what to show. Ids are stored in the `statsHidden` setting: never rename one.
 *
 * "P&L" below means the amount in the chosen unit: dollars net of fees, or points per
 * contract before fees (the Points | $ switch).
 */
import { SCORECARD_HELP } from './scorecardHelp';

export interface StatHelp {
  title: string;
  /** One or two plain sentences. */
  text: string;
  formula?: string;
}

export type StatGroup = 'summary' | 'process' | 'charts' | 'breakdowns' | 'risk';

export interface StatItem extends StatHelp {
  id: string;
  group: StatGroup;
}

/** In the order they appear on the page. */
export const GROUP_TITLES: Record<StatGroup, string> = {
  summary: 'Summary',
  process: 'Process',
  charts: 'Charts and pies',
  breakdowns: 'Breakdowns',
  risk: 'Consistency and risk',
};

export const STATS: StatItem[] = [
  // ---------- summary (the top of the page) ----------
  {
    id: 'net',
    group: 'summary',
    title: 'Net P&L',
    text: 'Total profit or loss of the closed trades. In $ mode fees are subtracted; in points mode it is points per contract, before fees. Below it: how many trades that is.',
    formula: 'sum of P&L of closed trades',
  },
  {
    id: 'winRate',
    group: 'summary',
    title: 'Win rate',
    text: 'Share of closed trades that made money. Breakeven trades count as not winning.',
    formula: 'winning trades ÷ closed trades',
  },
  {
    id: 'payoff',
    group: 'summary',
    title: 'Payoff',
    text: 'Your average win next to your average loss, and how many times bigger the win is. Below it: the win rate you need just to break even with that payoff. Win more often than that and you make money.',
    formula: 'payoff = average win ÷ |average loss|;  break-even win rate = 1 ÷ (1 + payoff)',
  },
  {
    id: 'expectancy',
    group: 'summary',
    title: 'Expectancy',
    text: 'What an average trade made: the amount you can expect per trade if nothing changes. Below it, the profit factor: how much you made for each 1 you lost (above 1 is profitable).',
    formula: 'expectancy = net P&L ÷ closed trades;  profit factor = total of winners ÷ |total of losers|',
  },
  {
    id: 'maxDrawdown',
    group: 'summary',
    title: 'Max drawdown',
    text: 'The biggest drop of the equity curve from a high point to a later low point: the worst losing stretch.',
    formula: 'max over time of (highest running P&L so far − running P&L)',
  },
  {
    id: 'scorecard',
    group: 'summary',
    ...SCORECARD_HELP.card,
  },
  {
    id: 'afterStreak',
    group: 'summary',
    ...SCORECARD_HELP.afterStreak,
  },
  {
    id: 'highlights',
    group: 'summary',
    title: 'Highlights',
    text: 'Your best and worst playbook, tag, hour and weekday by P&L, and the tag that shows up far more on losing trades than on winners. Only groups with at least 10 closed trades count, so one lucky trade can’t make the list.',
  },

  // ---------- process: did you follow your playbook? ----------
  {
    id: 'processGrid',
    group: 'process',
    title: 'Good and bad trades',
    text: 'A reviewed trade followed its playbook when it has one and every item of its checklist is ticked; otherwise it didn’t. Crossed with win or loss, that gives good wins, good losses (the cost of doing business), bad wins (luck rewarding a habit) and bad losses. Trades count once you tick Reviewed; a playbook without a checklist leaves its trades unrated. Click a box to see its trades.',
    formula: 'process rate = trades that followed ÷ rated trades;  expectancy = net P&L ÷ trades, for each side',
  },
  {
    id: 'processSkipped',
    group: 'process',
    title: 'Skipped checklist items',
    text: 'Which checklist items you skip most, and what the trades where you skipped them made. Fix the costliest one first. “No playbook chosen” counts reviewed trades without a playbook.',
    formula: 'skip rate = trades where the item was not ticked ÷ rated trades whose checklist had it',
  },
  {
    id: 'processByPlaybook',
    group: 'process',
    title: 'Process by playbook',
    text: 'For each playbook: how often you follow it, and what it makes when you do and when you don’t. Losing even when followed points at the playbook; often not followed points at discipline. A verdict needs at least 5 rated trades. Click a row to see its trades.',
  },
  {
    id: 'processOverTime',
    group: 'process',
    title: 'Process rate over time',
    text: 'The share of rated trades that followed their playbook, per week (by trade date). Click a week to see its trades.',
  },

  // ---------- charts and pies ----------
  {
    id: 'equity',
    group: 'charts',
    title: 'Equity curve',
    text: 'Running total of P&L, one step per closed trade in the order they were closed. The shaded area is the max drawdown. Click a point to open that trade.',
    formula: 'equity after trade n = P&L of trades 1 … n',
  },
  {
    id: 'byTag',
    group: 'charts',
    title: 'Tag breakdowns',
    text: 'Pie of the tags on your trades, for all tags or one tag group. Hover or click a slice for the stats of the trades with that tag, split into long and short. A trade with several tags counts once under each, so shares are of tag uses, not trades.',
    formula: 'share = trades with the tag ÷ all tag uses in the pie',
  },
  {
    id: 'directionPie',
    group: 'charts',
    title: 'Long vs short',
    text: 'Pie of long and short closed trades. Hover or click a side for its stats and the tags used most on it.',
    formula: 'share = trades in that direction ÷ closed trades',
  },
  {
    id: 'outcomePie',
    group: 'charts',
    title: 'Winners vs losers',
    text: 'Pie of winning, losing and breakeven closed trades (judged in the chosen unit). Hover or click a slice for its stats, how it splits into long and short, and the tags used most on it.',
    formula: 'share = trades with that outcome ÷ closed trades',
  },

  {
    id: 'scatter',
    group: 'charts',
    title: 'Scatter plots',
    text: 'One dot per closed trade, with what goes across and what goes up chosen on each card (P&L, R, MAE, MFE, initial risk, contracts, time in trade, entry time, date or fees). Add as many as you like. Hover a dot for the trade, click it to open the trade. The line of best fit is the straight line closest to the dots (least squares); the bands are 1 and 2 standard deviations of the dots above and below it. Trades without a value (e.g. no stop, so no R) are left out.',
    formula: 'line: y = a + b·x minimizing Σ(y − line)²; r = correlation; SD = √(Σ(y − line)² ÷ (n − 2))',
  },

  // ---------- breakdowns (tabs) ----------
  { id: 'byPlaybook', group: 'breakdowns', title: 'By playbook', text: 'Stats per playbook. Click a row to see its trades.' },
  { id: 'byGrade', group: 'breakdowns', title: 'By grade', text: 'Stats per grade, best grade first. Click a row to see its trades.' },
  { id: 'byHour', group: 'breakdowns', title: 'By time of day', text: 'Stats per hour the trade was entered, in your display timezone.' },
  { id: 'byWeekday', group: 'breakdowns', title: 'By day of week', text: 'Stats per weekday of the trade’s date (the date on the Days page).' },
  {
    id: 'byDuration',
    group: 'breakdowns',
    title: 'By duration',
    text: 'Stats per holding time: how long the position was open, from the first entry to the last exit.',
  },
  {
    id: 'byContract',
    group: 'breakdowns',
    title: 'By instrument',
    text: 'Stats per instrument. Sizes and expiries are combined: NQ, MNQ and NNQ, in any month, all count as NQ (P&L in points per contract is the same for each size). Click a row to see its trades.',
  },
  { id: 'bySize', group: 'breakdowns', title: 'By position size', text: 'Stats per the largest number of contracts held at once during the trade.' },

  // ---------- consistency and risk (the bottom of the page) ----------
  {
    id: 'histogram',
    group: 'risk',
    title: 'Trades by P&L',
    text: 'How many trades fell in each P&L range. A breakeven trade counts in the range starting at 0. When a few huge trades would stretch the chart, the most extreme 2% at each end are grouped into one bar at each end.',
  },
  {
    id: 'streaks',
    group: 'risk',
    title: 'Longest streaks',
    text: 'Your longest winning streak (most winning trades in a row) and longest losing streak (most losing trades in a row), and the streak you are on now, in the order trades were closed. A breakeven trade ends a streak.',
  },
  {
    id: 'maxRunup',
    group: 'risk',
    title: 'Max run-up',
    text: 'The biggest rise of the equity curve from a low point to a later high point: the best winning stretch.',
    formula: 'max over time of (running P&L − lowest running P&L so far)',
  },
  {
    id: 'avgR',
    group: 'risk',
    title: 'Average R',
    text: 'Average result in multiples of the initial risk, for trades with an initial stop set. +2R = made twice what was risked.',
    formula: 'R = net P&L ÷ (|avg entry − stop| × point value × contracts); average over trades with a stop',
  },
  {
    id: 'sharpe',
    group: 'risk',
    title: 'Sharpe ratio',
    text: 'Return per unit of day-to-day swings, annualized. Higher = steadier results. Uses daily P&L (days with closed trades only) because the app doesn’t know your account size; compare it between your own periods, not with funds. Needs 2+ trading days.',
    formula: 'average daily P&L ÷ standard deviation of daily P&L × √252',
  },
  {
    id: 'sortino',
    group: 'risk',
    title: 'Sortino ratio',
    text: 'Like Sharpe, but only losing days count as risk, so big winning days don’t lower it. Empty when there are no losing days.',
    formula: 'average daily P&L ÷ √(average of min(daily P&L, 0)²) × √252',
  },
  {
    id: 'calmar',
    group: 'risk',
    title: 'Calmar ratio',
    text: 'Yearly P&L compared with the worst drawdown: how many drawdowns a year of trading like this would earn back.',
    formula: 'average daily P&L × 252 ÷ max drawdown',
  },
];

/** Help for table columns that are not stats of their own on the page. */
const COLUMN_HELP: (StatHelp & { id: string })[] = [
  {
    id: 'trades',
    title: 'Trades',
    text: 'Number of closed trades, split into winners, losers and breakeven. Open trades are listed but not counted in any stat.',
  },
  {
    id: 'profitFactor',
    title: 'Profit factor',
    text: 'How many dollars (or points) you made for each one you lost. Above 1 is profitable; ∞ means no losing trades.',
    formula: 'total of winning trades ÷ |total of losing trades|',
  },
  {
    id: 'avgWin',
    title: 'Average win',
    text: 'Average P&L of the winning trades. The largest single win is shown below it.',
    formula: 'total of winning trades ÷ number of winners',
  },
  {
    id: 'avgLoss',
    title: 'Average loss',
    text: 'Average P&L of the losing trades (a negative number). The largest single loss is shown below it.',
    formula: 'total of losing trades ÷ number of losers',
  },
];

export const STAT_BY_ID = new Map<string, StatHelp>([...STATS, ...COLUMN_HELP].map((s) => [s.id, s]));


/** Help for an id (a stat, or a table column that shares a stat's id). */
export function helpFor(id: string): StatHelp {
  const help = STAT_BY_ID.get(id);
  if (!help) throw new Error(`No help text for "${id}"`);
  return help;
}
