# Trustia.gr

A marketplace where people in Greece find a local professional, such as a plumber, an electrician or a hairdresser, and book them. Customers use it for free, and professionals pay a flat subscription instead of a commission on each job.

**Live demo: [www.trustia.gr](https://www.trustia.gr)** (Greek, with English under [`/en`](https://www.trustia.gr/en))

![The home page: choose a service and a place](docs/images/home.png)

## Read this first

- **It is a demo and a learning project, not a running business.** The professionals and reviews on the live site are made up, bookings are not real appointments, and the payment pages charge nothing.
- **It was built together with [Claude](https://claude.com/claude-code), Anthropic's AI.** Stathi ([@noukist](https://github.com/noukist)) owns the project: what it should do, the rules it follows, and what goes live. Claude wrote most of the code, the tests and these documents.

## What it does

- **Search** by service, place, rating and kind of booking, with the distance to each professional
- **Three ways to book**: call, ask for a date, or pick an hour from the professional's calendar
- **Bookings with a deadline**: a request that nobody answers is closed, and both sides are told
- **Three kinds of review**: one that follows a completed booking counts more than one without
- **Staff groups**: a colleague can be given one task in one category, and every staff action is recorded
- **Notifications** on the site, by email and on the phone

## How it is put together

```mermaid
flowchart TB
    person["Browser<br/>customer, professional, staff"]

    subgraph vercel["Vercel"]
        next["Next.js 16<br/>pages and server actions"]
    end

    subgraph supabase["Supabase"]
        auth["Sign-in"]
        db[("PostgreSQL<br/>data, access rules, booking rules")]
        files["Photos"]
        clock["Clock, every 5 minutes<br/>reminds and closes bookings"]
        sender["Edge Function<br/>sends notifications"]
    end

    out["Email (Resend) and phone notifications"]

    person --> next
    person -->|"direct calls, under the same access rules"| db
    person --> auth
    person --> files
    next --> db
    clock --> db
    clock -->|"asks it to send what waits"| next
    next -->|"after an action"| sender
    sender --> db
    sender --> out
```

The arrow from the browser straight to the database is the important one. Anyone can call the database without our pages, so the access rules live in the database and not on the screen. [Why, and what that costs](docs/decisions/001-rules-in-the-database.md).

| Folder | What is in it |
|---|---|
| [`app/[locale]/`](app/%5Blocale%5D) | The pages, in Greek and English |
| [`app/actions/`](app/actions) | What the server does when a button is pressed |
| [`components/`](components), [`lib/`](lib) | Parts of the pages, and shared code |
| [`supabase/migrations/`](supabase/migrations) | The database, step by step: tables, access rules, functions |
| [`tests/copy/`](tests/copy) | The full check: people who sign in, book, review and try to break in |

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 and [Docker](https://www.docker.com/products/docker-desktop/), running. No accounts or keys: the commands build a small copy of the site's database with made-up people. The first time downloads about 2 GB.

```bash
git clone https://github.com/noukist/trustia-gr.git
cd trustia-gr
npm ci
node tests/local/copy.mjs start    # the database, with made-up people
cp .env.copy .env.local            # tells the site to use it
npm run dev                        # http://localhost:3000
```

Sign in as any of the made-up people in [`tests/local/people.mjs`](tests/local/people.mjs): a customer, a professional or the admin. The emails the copy sends are caught at http://localhost:54324 and reach nobody.

When you are done, `node tests/local/copy.mjs stop` removes the copy. Address suggestions, translation of profiles, real emails and phone notifications need keys of outside services and stay off.

## How it is tested

```bash
npx playwright install chromium    # once
npm run check:all
```

This builds the copy from zero, builds the site, runs the tests in a real browser and removes the copy. It cannot reach the live site. If you have a copy open from the steps above, it is replaced. GitHub runs the same check on every pull request ([workflow](.github/workflows/full-check.yml)).

Two files are worth opening first:

- [`05-forbidden.spec.ts`](tests/copy/05-forbidden.spec.ts) goes straight to the database, as someone who means harm would, and expects to be refused.
- [`06-break-it.spec.ts`](tests/copy/06-break-it.spec.ts) tries double clicks, lost internet, and twelve requests for the same hour at the same moment.

**Not tested:** Safari and Firefox, real phones, many visitors at once, Google sign-in, and real payments.

## More

[Decisions](docs/decisions): what was chosen, what was rejected and why.

There is no licence yet, so all rights are reserved.
