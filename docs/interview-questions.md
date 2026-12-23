# Ten questions about this project

Questions an interviewer is likely to ask, each with the place in the code that answers it. The answers are empty on purpose: Stathi writes them, in their own words, after reading the file. An answer that cannot be written yet shows what to learn next.

A good answer is three or four sentences: what the problem was, what we did, and what it costs.

## 1. A customer opens the browser's developer tools and asks the database for everybody's bookings. What happens?

Read: [`05-forbidden.spec.ts`](../tests/copy/05-forbidden.spec.ts), tests Χ2 and Χ3, then [decision 001](decisions/001-rules-in-the-database.md)

**Answer:**

## 2. Two customers press "book" for the same hour at the same moment. How does only one get it?

Read: `refuse_taken_slot()` in [`022_security_rules.sql`](../supabase/migrations/022_security_rules.sql), and tests Σ2 and Σ3 in [`06-break-it.spec.ts`](../tests/copy/06-break-it.spec.ts)

**Answer:**

## 3. The site shows a professional's phone to signed-in customers. What stops one of them from collecting every phone?

Read: `reveal_phone()` in [`032_contact_functions.sql`](../supabase/migrations/032_contact_functions.sql), and [`reveal-phone.ts`](../app/actions/reveal-phone.ts)

**Answer:**

## 4. What states can a booking be in, and what happens when nobody answers?

Read: the drawing at the top of [`031_booking_clock.sql`](../supabase/migrations/031_booking_clock.sql), then `booking_action()` in the same file

**Answer:**

## 5. The clock runs every five minutes. Why does nobody get the same reminder twice?

Read: the table `booking_steps` and the function `booking_step()` in [`031_booking_clock.sql`](../supabase/migrations/031_booking_clock.sql)

**Answer:**

## 6. How can a colleague manage only the cleaners, and nothing else?

Read: [`028_groups_and_permissions.sql`](../supabase/migrations/028_groups_and_permissions.sql), [`permissions.ts`](../lib/access/permissions.ts), and test Ο1 in [`09-staff.spec.ts`](../tests/copy/09-staff.spec.ts)

**Answer:**

## 7. A professional writes a small program in their description instead of text. What happens to the people who open the profile?

Read: [`json-ld.ts`](../lib/json-ld.ts) and [`07-user-text.spec.ts`](../tests/copy/07-user-text.spec.ts)

**Answer:**

## 8. How do you test sign-in, bookings and the admin without touching real people or the live database?

Read: [`copy.mjs`](../tests/local/copy.mjs), and the check of the addresses at the top of [`lib.ts`](../tests/copy/lib.ts)

**Answer:**

## 9. Why is there no AI model behind the search yet, and how will you know when one is worth paying for?

Read: [decision 002](decisions/002-measure-before-a-model.md)

**Answer:**

## 10. What did Claude do here, and what did you do?

Read: "Read this first" in the [README](../README.md), the rules given to Claude in [`CLAUDE.md`](../CLAUDE.md), and the [history of the changes](https://github.com/noukist/trustia-gr/commits/master)

**Answer:**
