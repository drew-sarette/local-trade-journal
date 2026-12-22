/**
 * Coach prompts: what to ask the AI to do with the exported journal data. The defaults below
 * seed the `coachPrompts` setting; the user can edit, add, reorder and delete prompts in
 * Settings → AI coach prompts. The export puts the prompt first, then the data.
 */

import type { CoachPrompt } from '../../db/settings';

export type { CoachPrompt };

export const COACH_INSTRUCTIONS = `You are my trading coach. After this prompt is an export from my trading journal: futures day trading, with stats, a trader scorecard in R, breakdowns, my trading days and my recent trades with journal notes.

How to coach me:
- Use only this data. Quote the numbers behind every point (for example "09:00–10:00: −$420 over 20 trades").
- Focus on process and behaviour I control: when I trade, what I trade, sizing, holding time, how I take losses, keeping to my loss limit, and patterns in my notes and tags. Do not predict markets or suggest specific trades.
- Weigh sample size. Call out anything based on fewer than about 20 trades or 5 days as tentative.
- Be direct and specific. Skip generic trading advice.

Answer in this format:
1. **Summary**: two or three sentences on where I stand.
2. **Strengths**: the three things working best, with numbers.
3. **Leaks**: the three things costing me most, with numbers and the likely cause.
4. **Rules for next week**: one to three concrete, checkable rules (for example "no trades after two losses in a row").
5. **Question to journal on**: one question for me to answer in my journal.

Then ask whether I want to dig into any point.`;

export const DEFAULT_COACH_PROMPTS: CoachPrompt[] = [
  { id: 'default-review', name: 'Coach review', text: COACH_INSTRUCTIONS },
  {
    id: 'default-leaks',
    name: 'Find my leaks',
    text: `Act as a trading performance analyst. Using only the journal data after this prompt, find where I lose money.

- Check every breakdown: time of day, weekday, playbook, grade, tags, instrument, direction, holding time and position size. Also look at what happens after a loss, on days I hit my loss limit, and in my notes.
- Rank the five biggest leaks by money lost. For each, give the numbers (trades, net P&L, win rate), the likely cause, and one checkable rule that would stop it.
- Say how much better my results would have been without each leak.
- Mark anything with fewer than about 20 trades as tentative.`,
  },
  {
    id: 'default-plan',
    name: 'Plan next week',
    text: `Help me write my trading plan for next week, based only on the journal data after this prompt.

Write a one-page plan with:
1. **When I trade**: the hours and days to trade and to avoid, with the numbers behind them.
2. **What I trade**: the playbooks and instruments to focus on, and any to drop for now.
3. **Risk**: position size, a daily loss limit and a daily profit target that fit my results, and when to stop for the day.
4. **Checklist**: five yes/no questions to answer before each trade.
5. **One focus**: the single behaviour to work on this week, and how I will measure it.

Keep it short enough to print and keep on my desk.`,
  },
  {
    id: 'default-mindset',
    name: 'Review my notes',
    text: `Read my trade and day journal notes in the data after this prompt as a trading psychology coach.

- Find recurring emotions, thoughts and situations (for example fear of missing out, revenge trading, hesitation, overconfidence after wins), and quote the notes that show them.
- Link each pattern to results: what the trades and days with it made or lost.
- Point out what I do well on my good days.
- Suggest two or three specific habits or routines to try, and a question to answer in my journal each day this week.

Be kind but honest.`,
  },
];
