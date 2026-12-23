# 001: Access rules live in the database, not on the screen

**State:** on the live site.

## The problem

The site's code runs in the visitor's browser, and the browser holds a public key that can call the database directly. So anyone can skip our pages and send their own requests. A button that is hidden is still a door that is open.

## What was chosen

PostgreSQL decides who may do what, on every request, whichever way the request came:

1. **Row rules (RLS)** say which rows a person may see or change. A customer sees their own bookings.
2. **Column rights** hide single fields. Nobody can read the phone column of professionals. The function `reveal_phone()` gives one number at a time, with a daily limit.
3. **Triggers** protect fields that even the owner of a row must not set, such as a professional's own rating.
4. **Functions** are the only way to do steps that have rules. `booking_action()` accepts, declines or cancels a booking.

The screen still hides buttons that would be refused, but only to be kind to the user.

## What was rejected

- **Hiding things on the screen only.** It stops nobody who opens the browser's developer tools.
- **Checking only in our server code.** The database would still answer direct calls, so one forgotten check would be enough.
- **Letting the server do everything with the master key.** That key ignores all rules, so each mistake in our code would reach everyone's data. [`lib/supabase/service.ts`](../../lib/supabase/service.ts) says where it may be used.

## What it costs

- Part of the logic is in SQL, which is harder to read and to change than TypeScript.
- Rules on one table add up. An old, loose rule once stayed next to the strict ones, and the loose one won until [migration 022](../../supabase/migrations/022_security_rules.sql) removed it.
- A new column of `professionals` or `reviews` is invisible to the site until a migration allows it.
- The rules need their own tests, which talk to the database without our pages.

## Where to look

- [`022_security_rules.sql`](../../supabase/migrations/022_security_rules.sql): the guards on rows and fields
- [`033_close_contact_columns.sql`](../../supabase/migrations/033_close_contact_columns.sql): the column rights
- [`05-forbidden.spec.ts`](../../tests/copy/05-forbidden.spec.ts): what must not be possible
