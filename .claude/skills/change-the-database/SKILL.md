---
name: change-the-database
description: Writes a Supabase migration for Trustia that is safe to release - free number, access rules, column rights, runs twice, works with the code that is live. Use for any new or changed table, column, policy, trigger, function or bucket, and whenever a file in supabase/migrations is written, renamed or reviewed.
---

# Change the database

Anyone can call the database without our pages. So every rule lives in the database, and the page only explains it.

## 1. Take a number

`.claude/skills/change-the-database/scripts/numbers.sh` lists the numbers taken in every branch. Some ranges are promised to threads that have pushed nothing yet, and git cannot show those: look for ranges such as "115-119" in `/release-plan.md` of the project memory and stay out of them, or in the one you were given. Never edit a migration that has run on live: write a new one.

## 2. Write it

Start with a comment in plain words: what changes, why, "Safe to run again", and what it deletes, if anything. Then:

- **Runs twice without harm**: `IF NOT EXISTS`, `CREATE OR REPLACE`, `DROP POLICY IF EXISTS` before `CREATE POLICY`, the same for triggers and constraints. `ADD CONSTRAINT ... NOT VALID` when old rows may break the rule.
- **New table**: `ENABLE ROW LEVEL SECURITY`, then `REVOKE ALL ... FROM anon, authenticated`, then only the rights a page needs.
- **New column on `professionals` or `reviews`**: nobody can read it until you `GRANT SELECT (column) ... TO anon, authenticated` (migration 033 closed these tables column by column). Phone, email and internal columns stay closed.
- **Function with `SECURITY DEFINER`**: `SET search_path = public`, check `auth.uid()` inside, and `REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated` before granting. Supabase gives new functions to everybody by itself.
- **What the browser sends is a wish**: price, status, dates, counters and owner are set by a trigger, whatever arrives. The errors the site understands are short words such as `invite_limit`.
- **Counting before allowing** ("30 a month"): `pg_advisory_xact_lock` first, or many requests at once pass together. `036` shows the pattern.
- **Replacing a function or policy**: start from its newest version, also in the waiting branches, or you quietly undo someone's fix: `git grep -n "FUNCTION public.the_name" $(git branch -r | grep claude/) -- supabase/migrations`

## 3. Prove it (skill `test-on-a-copy`)

1. Run the file on the running copy, then run it again.
2. The code that is live must work on the new database, because the database step comes minutes or days before the merge. Run the stories of `master` against it.
3. Try each new right as visitor, other customer, other professional and staff without the right. Changing nothing without an error also counts as refused: check the row.
4. Add the stories to `tests/copy/`.

## 4. Say how to release it

In the pull request, under "Release order": run before or after the merge, what depends on it (another migration, an Edge Function), what it deletes, and how to go back. Do not run it on live yourself: that is skill `release-to-live`.
