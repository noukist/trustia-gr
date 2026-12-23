# 002: Measure the free word rules before paying for a model

**State:** built as a draft in [pull request 46](https://github.com/noukist/trustia-gr/pull/46). It is not on the live site, and no AI model is connected.

## The problem

A customer writes what is wrong at home, in their own words, and does not know which trade to look for. A language model could answer that, but it costs money on every request, can be slow, and can be wrong. "AI would be better" is a guess until there is a number to compare with.

## What was chosen

Build the free version first, and give it an exam.

- 172 made-up requests, each with the right answer. Half are for practice, half are the exam. Whoever improves the rules looks only at the mistakes of the practice half.
- Free rules look for words that point to a trade or a danger, such as "sink" or "socket".
- A model can be connected later in one place. If it is slow, fails or gives an answer that is not in our list, the free rules answer instead.

| Free rules, first answer right | |
|---|---|
| Plain requests, such as "water is running under the sink" | 25 of 26 |
| Hard requests, such as "the shower runs like a thread" | 22 of 111 |
| The whole exam half | 36 of 84 (43%) |

The table shows where a model could earn its cost: not on the plain requests, only on the hard ones, where no known word appears. Those are the numbers it has to beat.

Danger, such as a smell of gas, is checked by fixed rules before any model, and the safety advice is text written in advance. In the set, the rules caught all 9 requests about gas, electricity, fire or a lift, and missed the tenth: a balcony that may fall.

## What was rejected

- **A model from the first day.** We would pay without knowing what for, and could not say how much better it is.
- **Word rules only, for good.** 22 of 111 is too low for the people who need help most.
- **An agent** that picks its own next step. The steps are always the same, so a fixed order in code is cheaper and easier to test.

## What it costs

- We wrote the 172 requests ourselves. Real customers will write differently, so the real score is unknown.
- 43% is not good enough to be useful alone. The feature is closed by default.

## Where to look

All on the branch of pull request 46:

- [`triage.ts`](https://github.com/noukist/trustia-gr/blob/claude/ai-request-triage/lib/ai/triage/triage.ts): the fixed order of the steps
- [`guard.ts`](https://github.com/noukist/trustia-gr/blob/claude/ai-request-triage/lib/ai/triage/guard.ts): what may go to a model and what may come back
- [`requests.csv`](https://github.com/noukist/trustia-gr/blob/claude/ai-request-triage/tests/ai/requests.csv): the exam. `npm run check:ai` on that branch prints the score
