---
name: test-on-a-copy
description: Runs Trustia on a throwaway copy (site, database, made-up people, email catcher) to try or test a change. Use before calling any code or database change of this repository finished, to reproduce a bug, to take pictures of pages, or when tests, Docker or signing in as a customer, professional or admin come up.
---

# Test on a copy

Never test against the live site or its database, not even by reading as a signed-in person. Vercel also forbids attack tests on its servers.

## While you work

```bash
S=.claude/skills/test-on-a-copy/scripts/site.sh
$S up                      # about 2 minutes: Docker, npm ci, copy, build, http://localhost:3100
$S build                   # after a change in the code, about 10-30 seconds
$S test 03 05 -g "Π5|Χ2"   # files that start with 03 and 05, only these stories
$S sql "select ..."        # the copy's database, as its owner
$S sql < supabase/migrations/NNN_name.sql   # a new migration, on the running copy
$S down
```

- People and their password: `tests/local/people.mjs`. Emails the copy sends: http://localhost:54324.
- Run only what your change touches while you work. A failed story: run that one again, not everything.
- The copy has 7 people and almost no data. Make what you need with `makeBooking` and `root` from `tests/copy/lib.ts`, or with `$S sql`.

## Before you say it works

1. Add a story for each new page, right, table or rule to `tests/copy/`. A rule also needs the attack: the same action by a visitor, another customer and another professional, straight at the database (`05-forbidden.spec.ts` shows how).
2. See the new story fail without your change, once. A story that cannot fail proves nothing.
3. `npm run check:all` once, at the end. It starts from zero and removes the running copy. On GitHub it runs by itself only on pull requests to `master`: for a branch on top of another branch, run it here.

## What a green check does not say

- `tests/e2e/` skips everything that needs a sign-in, so its green says nothing about bookings or the dashboard. `tests/copy/` is the one that signs in.
- The copy sends nothing outside: Resend, Google, Stripe, phone notifications and the Edge Functions do not run there. Say so in the pull request, under "Not tested".
- Not covered by it: Safari, Firefox, real phones, many visitors at once.
- Test addresses end in `.test` or `.invalid`. Never a real person's address, never the owner's.
