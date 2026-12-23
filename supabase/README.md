# The database of Trustia

## Where the truth is
- `tests/local/db/010_live_tables.sql`: the tables as the first months left them.
- `migrations/018` and later: every change since then, in order. A new change is a new file.
- `migrations/001` to `017` and `019`: history. **They cannot rebuild the database**: 001 stops at a table
  it mentions before creating it, and live was later changed by hand. Only 007, 008 and 009 are still used.

`npm run check:schema` (needs Docker, 1-2 minutes) builds the database from these files and compares every
table, column, rule, function and right with `tests/schema/live.tsv`, the shape of live when it was last read.
It never connects to live, so a change made by hand on live shows only after the next reading.

## After a migration runs on live
1. Run `tests/schema/fingerprint.sql` on live (it only reads the catalogue, never a person's row).
2. Put the answer in `tests/schema/live.tsv`. In `tests/schema/live.json` add the migration's number and the date.
3. `npm run check:schema`. A difference means that live and the repository do not say the same thing.

## If the project is lost, or for a new owner
1. Make a new, empty Supabase project.
2. `npm run check:schema -- one-file rebuild.sql`, then `psql "<connection string>" -v ON_ERROR_STOP=1 -f rebuild.sql`.
   The file includes migrations that may not be on live yet.
3. By hand, because the database does not hold them:
   - Sign-in: Google keys, site address and allowed return addresses, the email texts of `templates/`, the email sender.
   - The function `send-notification-emails` with "verify JWT" off, and its secrets (search it for `Deno.env.get`).
   - The settings of the site in Vercel, and the first admin (a row in `user_roles`).
   - Another address than www.trustia.gr: the clock in `031_booking_clock.sql` calls it.

This brings back the **shape**. The people, bookings, reviews and photos come back only from a backup.
