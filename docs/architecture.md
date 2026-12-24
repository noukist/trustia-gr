# The umbrella: how Trustia is put together

One page for whoever adds something. Checked against the code and the live database on 24 December 2026.

```mermaid
flowchart TB
  P["Pages: app/, components/<br/>show and ask, decide nothing"]
  L["Rules in words: lib/<br/>places, search words, texts, emails"]
  D["The database: supabase/<br/>tables, rights, rules that must never break"]
  O["Outside: Google sign-in, Resend, Stripe (demo), phone notifications"]
  P --> L --> D
  D -- "clock, every 5 minutes" --> F["Function that sends<br/>emails and phone notifications"]
  F --> O
  subgraph Parts["The parts, side by side in the database"]
    A["People<br/>professionals, customers,<br/>areas, services, photos, licences"]
    B["Work<br/>bookings, hours, reviews"]
    C["Money<br/>subscriptions, prices, invoices"]
    M["Messages<br/>notifications, inbox, consent"]
    R["Running it<br/>groups, rights, history, settings"]
  end
  D --- Parts
```

## Four rules
1. **Each fact lives in one place.** Everything else points to it.
2. **The database refuses** links to nothing and values that do not exist. A page can be bypassed; the database cannot.
3. **Something new gets its own tables** beside the others and points to them. It does not add columns to `professionals` or `bookings`.
4. **Every record has an id that never changes and a date of last change.** Then sending data to another system is a small job:
   "give me what changed since yesterday", translate, send. Nothing else is prepared for it, on purpose.

## Where a new part goes
Example: professionals sell gift cards.
1. **A migration** with its own table, `gift_cards`: `id uuid`, `professional_id` pointing to `professionals`, `created_at`,
   `updated_at` with the trigger `update_updated_at()`, a CHECK for every list of words, row rules in the same file.
2. **Changes that need a decision** (pay, cancel, refuse) are database functions, so that every page and every future app obeys them.
3. **A right** in `private.permissions`, if staff will handle it, and a line in the history.
4. **Words** in `messages/`, and a page or a tab that reads with `mustRead` (`lib/supabase/must-read.ts`).
5. **A story** in `tests/copy/`, including somebody who must not be allowed.

It tells people something? Add a row to `notifications`; the email and the phone follow by themselves.

## The four rules against today's 42 tables
| Rule | Result | Where it fails |
|---|---|---|
| Fixed id | 42 of 42 have a primary key | none |
| Links and values | Good. Live had no row that breaks a rule | 10 rules and 2 links were only in the pages: migration 171 |
| Date of last change | 12 of 42 kept by the database before, 18 with migration 171 | Lists that are replaced whole (hours, areas) and history that never changes do not need one |
| One place for each fact | **The weak one** | Below |

### Facts that live in two places
| Fact | Also in | Harm today | Fix | Size |
|---|---|---|---|---|
| Areas of Greece | `lib/regions.ts` and the table `service_areas` (a test compares them); `professional_areas` keeps ids as plain text | a wrong id is accepted | a link from `professional_areas` to `service_areas` | small |
| Who comes up for a place, and the places of new members | `search_professionals()` and, for the pages of areas, `lib/areaPages.ts` with `lib/new-members.ts` | none: stories Χ71, Χ77 and Χ100 compare them | the pages of areas ask the function too | small |
| Period and plan of a subscription | `starts_at` and `start_date`, `ends_at` and `end_date`, `billing_plan` and `plan_type`, `is_founding` and `founding_member`, `total_amount` and `amount_paid` | none: no page reads the second of each pair, only the function that creates a subscription writes some | stop writing them, then drop | small |
| Hour of a booking | `start_time` and `booking_time`; `duration_minutes` and `total_duration`; `status` and `no_show` | none seen on live | the calendar form still writes `booking_time`: stop, then drop it and `total_duration`, then `no_show` | small, after PR 45 |
| Category lists and prices | `lib/constants.ts` as a spare copy | an old price could be shown if the database is away | after PR 43 keep only the names there | small |
| Level (`tier`) and plan of a professional | copied from the category and the subscription | none: 0 of 1,009 differ on live | leave the level; drop the plan after PR 54 | small |
| Email | `auth.users`, `customers`, `professionals` | a person who changes their sign-in email keeps the old one in the others | decide which one we write to, then copy by trigger | medium |

Not a double: a booking keeps the customer's name and phone **as they were that day**, and `rating` with `review_count` are
sums kept by a trigger, so that search is fast.

### Known limits
- A deleted row leaves no trace for another system, except where there is `deleted_at`. Decide it when a first real connection exists.
- `scheduled_emails`, `invoices`, `customer_addresses`, `platform_features` are empty or unused by the pages. They cost nothing; whoever builds on them should first check that they fit.
