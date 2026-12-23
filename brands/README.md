# The site under another name

`node scripts/new-brand.mjs brands/<brand> <new folder>` writes a copy of the site with the name, addresses and contact details of `brands/<brand>/brand.json`. This repository is never changed by it.

- **New brand:** copy `brands/lamprio`, fill in `brand.json`, run the command. It stops if a field is missing or if our name is left anywhere.
- **`files/`:** whatever is in `brands/<brand>/files` replaces the file with the same path: logo, icons, email pictures, home texts.
- **At the end** it lists what only a person can do, such as the keys of the buyer's accounts.
- **Update a buyer:** run it again into a new folder and copy the result over their repository. Changes they made by hand in the same files are lost, so put those in `files/`.
- `npm run check:brands` tries every brand. It runs on each pull request.

Lamprio is made up. Its `.example` addresses belong to nobody.
