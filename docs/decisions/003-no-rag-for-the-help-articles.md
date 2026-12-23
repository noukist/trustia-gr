# 003: No RAG for the help articles

**State:** proposed. The articles and the free search are built as a draft in [pull request 48](https://github.com/noukist/trustia-gr/pull/48). No AI is connected to them.

## The problem

People should find answers without writing to us. The usual advice today is a chatbot with RAG (retrieval-augmented generation): cut the texts into pieces, turn each piece into numbers that stand for its meaning, find the pieces closest to the question, and give those to a model that writes an answer.

RAG solves one problem: there is more text than a model can read at once, or than is worth paying for on every question. We have 15 articles, and expect about 40.

## What was chosen

1. **A free search that runs in the visitor's browser.** It compares how words sound, so it copes with missing accents, spelling mistakes and Greek written in Latin letters.
2. **If that is not enough, a model that picks an article.** All 40 fit in one request, so there is nothing to retrieve. It returns the name of an article and the site shows our own text, so it cannot invent a rule or a price.
3. **A person** is always one press away.

The search was measured on 50 questions kept apart from the ones used to improve it. For 46 of them an article has the answer: the right one came first in 39 and among the first three in 43. A model has to beat that to be worth its cost.

## What was rejected

- **RAG now.** It adds a table of vectors to keep up to date and a new way to fail, finding the wrong piece, for a problem we do not have.
- **A chatbot that writes its own answers.** A wrong sentence about money or cancellations would look like a promise from us.

## What it costs

- Sending every article with every question gets more expensive as the articles grow. This is right for 40, not for 4,000.
- We wrote the questions ourselves, so real use will show the true score.

## When to change our mind

If the articles no longer fit comfortably in one request, or if we search something larger. Searching the professionals by what they offer is such a case, because there can be thousands. That is where RAG is being tried, in [pull request 50](https://github.com/noukist/trustia-gr/pull/50).

## Where to look

On the branch of pull request 48: [`search.ts`](https://github.com/noukist/trustia-gr/blob/claude/project-thread-tus0vh/lib/help/search.ts), [`articles.ts`](https://github.com/noukist/trustia-gr/blob/claude/project-thread-tus0vh/lib/help/articles.ts) and the [questions](https://github.com/noukist/trustia-gr/blob/claude/project-thread-tus0vh/tests/help/questions.json).
