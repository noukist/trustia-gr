# The site under another name

`node scripts/new-brand.mjs brands/<brand> <new folder>` writes a copy of the site with the name, addresses and contact details of `brands/<brand>/brand.json`. This repository is never changed by it.

- **New brand:** copy `brands/lamprio`, fill in `brand.json`, run the command. It stops if a field is missing or if our name is left anywhere.
- **`files/`:** whatever is in `brands/<brand>/files` replaces the file with the same path: logo, icons, email pictures, home texts.
- **`without`** in `brand.json`: parts the buyer leaves out, for example `["referrals", "area-pages"]`. Their pages, buttons, texts and emails are not in the copy. In its database the tables and functions are there but closed: nobody who signs in can call or write them, and a test in the copy proves it. The buyer owns the database, so they could open them again, but there would be no page to use them. The parts are in `scripts/parts.mjs` (bookings in `scripts/part-bookings.mjs`), with a note on why reviews, the inbox and payments cannot leave yet.
- **At the end** it lists what only a person can do, such as the keys of the buyer's accounts.
- **Update a buyer:** run it again into a new folder and copy the result over their repository. Changes they made by hand in the same files are lost, so put those in `files/`.
- `npm run check:brands` tries every brand, and the first one without each part. If it says that a text was "found 0 times", a page has changed: correct that part in `scripts/parts.mjs`. It runs on each pull request.

Lamprio is made up. Its `.example` addresses belong to nobody.
