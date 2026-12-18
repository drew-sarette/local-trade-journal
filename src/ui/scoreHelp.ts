/** The ⓘ text of the trader score (see domain/score.ts), shared by the score card and the stats catalog. */
export const SCORE_HELP = {
  title: 'Trader score',
  text: 'Five parts of your trading, each scored 0–100, and their weighted average. Each part answers a different question. Expectancy (30%): what an average trade makes, in average losses; 0.25 = 50, 0.5 = 80, 1 or more = 100. Process (25%): share of reviewed trades that followed their playbook. Sortino (20%): how steady your days are, losing days only; 1 = 40, 2 = 70, 4 or more = 100. Drawdown (15%): loses 10 points for every average loss the max drawdown is deep. Loss limit (10%): share of days with a loss limit where you lost no more than it. Process, Sortino and Loss limit need 5 rated trades, trading days or days with a limit; until then the other parts share their weight. Needs 10 closed trades.',
  formula: 'score = Σ part score × weight',
};
