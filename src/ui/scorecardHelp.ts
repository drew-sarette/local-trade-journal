/** The ⓘ texts of the trader scorecard (see domain/scorecard.ts), shared by the card, the stats catalog and the coach export. */
import type { StatHelp } from './statsCatalog';

export const SCORECARD_HELP = {
  card: {
    title: 'Trader scorecard',
    text: 'Your edge measured in R: how many times your initial risk a trade made or lost. Only closed trades with a stop price count, because R needs the risk. MAE and MFE come from price bars or the values you entered on the trade. It follows the page’s filters; the Points | $ switch doesn’t change it.',
    formula: 'risk = |avg entry − stop| per contract;  R = net P&L ÷ (risk × point value × contracts)',
  },
  expectancy: {
    title: 'Net expectancy',
    text: 'What an average trade made in R, after fees. Above 0 means your trading makes money over time; 0.25R means $25 per trade for every $100 you risk.',
    formula: 'net expectancy = Σ R ÷ trades',
  },
  winRate: {
    title: 'Win rate vs break-even',
    text: 'Your actual win rate next to the win rate you need to break even with the size of your wins and losses. The gap is your edge. A big payoff needs few wins; a small one needs many.',
    formula: 'payoff = average win R ÷ |average loss R|;  break-even win rate = 1 ÷ (1 + payoff)',
  },
  capture: {
    title: 'Winners: MFE vs realized',
    text: 'How far your winners ran in your favor (MFE) next to what you actually kept. A low share means you exit winners early, or let them give back a lot. Only winners with an MFE count.',
    formula: 'kept = average realized R ÷ average MFE in R, over the same winners',
  },
  winnersMae: {
    title: 'Winners: average MAE',
    text: 'How far winners went against you before working. Well under 1R suggests your stop could be tighter; close to 1R means winners need most of the room you give them.',
    formula: 'MAE in R = MAE points ÷ risk points',
  },
  losersMfe: {
    title: 'Losers: average MFE',
    text: 'How far losers went your way before turning into a loss. Large numbers (say 1R or more) mean trades that were working could have been managed: a partial, a breakeven stop, or an earlier exit.',
    formula: 'MFE in R = MFE points ÷ risk points',
  },
  afterStreak: {
    title: 'Expectancy after a streak',
    text: 'How the next trade does after 1 or 2 wins, or 1 or 2 losses, in a row, next to all trades. Worse numbers after losses can mean revenge trading; after wins, overconfidence. The previous trades are all closed trades in the filter, by entry time and across days, even without a stop; “after 2 wins” includes longer streaks. A breakeven trade ends a streak. Rows with fewer than 5 trades are greyed out.',
    formula: 'expectancy = Σ R of the trades that follow ÷ their number',
  },
} satisfies Record<string, StatHelp>;
