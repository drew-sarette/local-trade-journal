/** The ⓘ text of the trader score (see domain/score.ts), shared by the score card and the stats catalog. */
export const SCORE_HELP = {
  title: 'Trader score',
  text: 'Six parts of your trading, each scored 0–100, and their average. Win rate and consistency (green days) score their percentage. Profit factor and win/loss size score 100 at 2.5 or more (1.0 = 40). Recovery (net P&L ÷ max drawdown) scores 100 at 3 or more, and 0 with a net loss. Drawdown loses 10 points for every average win the max drawdown is deep. Needs 10 closed trades.',
  formula: 'score = average of the six parts',
};
