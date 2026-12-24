// =============================================================
// tests/copy/14-formats.spec.ts: how prices, dates and numbers are written
// =============================================================
// The rules live in lib/format.ts. Pages may not write them by hand:
// the second test looks for the usual ways to do that.
// =============================================================

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { formatter } from "../../lib/format";
import { test, expect } from "./lib";

/** The space before € may not break into two lines, so it is a special one */
const plain = (text: string) => text.replace(/\s/g, " ");

test("Χ42 prices, dates and counts are written as each language writes them", () => {
  const el = formatter(false), en = formatter(true);
  const both = (one: (f: typeof el) => string) => [plain(one(el)), plain(one(en))];

  expect(both((f) => f.price(12))).toEqual(["12 €", "€12"]);
  expect(both((f) => f.price("2.75"))).toEqual(["2,75 €", "€2.75"]);
  expect(both((f) => f.price(1234.5))).toEqual(["1.234,50 €", "€1,234.50"]);
  expect(both((f) => f.rating(4))).toEqual(["4,0", "4.0"]);
  expect(both((f) => f.duration(90))).toEqual(["1 ώρα 30 λεπτά", "1 hour 30 minutes"]);
  expect(both((f) => f.duration(1))).toEqual(["1 λεπτό", "1 minute"]);
  expect(both((f) => f.distance(0.4))).toEqual(["κάτω από 1 χλμ.", "under 1 km"]);
  expect(both((f) => f.since("2026-05-04"))).toEqual(["Μάιο 2026", "May 2026"]);
  expect(both((f) => f.count(1, ["κριτική", "κριτικές"], ["review", "reviews"]))).toEqual(["1 κριτική", "1 review"]);
  expect(both((f) => f.count(0, ["κριτική", "κριτικές"], ["review", "reviews"]))).toEqual(["0 κριτικές", "0 reviews"]);

  // 22:30 in London is already the next day in Greece, and a plain date never moves
  expect(both((f) => f.moment("2026-12-23T22:30:00Z"))).toEqual(["24/12/2026, 00:30", "24/12/2026, 00:30"]);
  expect(both((f) => f.long("2026-12-24"))).toEqual(["24 Δεκεμβρίου 2026", "24 December 2026"]);
});

test("Χ43 no page writes a price or a date by hand", () => {
  const byHand: string[] = [];
  for (const folder of ["app", "components"]) {
    for (const file of readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".tsx"))) {
      readFileSync(join(folder, file), "utf8").split("\n").forEach((line, i) => {
        // Numbers for search engines keep their dot. "by hand:" gives the reason for an exception
        if (/toLocale(Date|Time)?String\(|toFixed\(|€\$?\{/.test(line) && !/ratingValue|\/\/ by hand: /.test(line)) byHand.push(`${folder}/${file}:${i + 1}`);
      });
    }
  }
  expect(byHand, "use lib/format.ts").toEqual([]);
});
