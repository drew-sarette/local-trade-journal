/** The ⓘ texts of the Day stats page and its sections. */
import type { StatHelp } from './statsCatalog';

export const DAY_HELP: Record<string, StatHelp> = {
  days: {
    title: 'Trading days',
    text: 'Days with at least one closed trade. A day is green when its closed trades add up to a profit, red when they add up to a loss, and flat at exactly 0 (in the chosen unit).',
  },
  greenRate: {
    title: 'Green days',
    text: 'Share of trading days that ended green.',
    formula: 'green days ÷ trading days',
  },
  avgDay: {
    title: 'Average day',
    text: 'What an average trading day made, with the average green day and average red day below it.',
    formula: 'net P&L ÷ trading days',
  },
  bestWorst: {
    title: 'Best and worst day',
    text: 'The trading days with the biggest profit and the biggest loss. Click to open the day.',
  },
  greenStreak: {
    title: 'Longest green streak',
    text: 'Most green days in a row. Only trading days count: a weekend or a day without trades doesn’t break a streak, a flat day does.',
  },
  redStreak: {
    title: 'Longest red streak',
    text: 'Most red days in a row. Only trading days count: a weekend or a day without trades doesn’t break a streak, a flat day does.',
  },
  current: {
    title: 'Current streak',
    text: 'Green or red days in a row up to your latest trading day.',
  },
  overTime: {
    title: 'Over time',
    text: 'Net P&L, green and red days per week, month or year. Weeks start on Sunday. Click a column or row to see its trades (with a Day tags filter, that list also shows the period’s other days).',
  },
  tags: {
    title: 'Tags on green and red days',
    text: 'A day has a tag when its day journal or any of its trades has it. “On green days” is the share of all green days with the tag; a tag much more common on red days than on green days is worth a look.',
    formula: 'on green days = green days with the tag ÷ all green days',
  },
};
