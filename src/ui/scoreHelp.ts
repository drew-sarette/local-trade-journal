/** The ⓘ text of the trader score (see domain/score.ts), shared by the score card and the stats catalog. */
export const SCORE_HELP = {
  title: 'Trader score',
  text: 'Six parts of your trading, each scored 0–100, and their weighted average. Win rate (15%): 60% or more = 100 (30% = 50). Payoff (15%): average win ÷ average loss; 1.0 = 40, 1.5 = 60, 2.0 = 80, 3.0 or more = 100. Process (25%): share of reviewed trades that followed their playbook. Sortino (20%): how steady your days are, losing days only; 1 = 40, 2 = 70, 4 or more = 100. Drawdown (15%): loses 10 points for every average loss the max drawdown is deep. Loss limit (10%): share of days with a loss limit where you lost no more than it. Process, Sortino and Loss limit need 5 rated trades, trading days or days with a limit; until then the other parts share their weight. Needs 10 closed trades.',
  formula: 'score = Σ part score × weight',
};
