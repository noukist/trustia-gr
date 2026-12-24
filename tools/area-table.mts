// =============================================================
// tools/area-table.mts
// =============================================================
//   npx tsx tools/area-table.mts
// Prints the rows of the table service_areas (migration 120) from
// lib/regions.ts. After a new place in the list: a new migration with
// its output. Test Τ1 of the full check fails when the two differ.
// =============================================================
import { areasIn, REGIONS } from "../lib/regions";

const rows = REGIONS.flatMap((r) => (r.sides.length > 0 ? r.sides : [null]).flatMap((s) =>
  areasIn(s ?? r).map((a) => `  ('${a.id}', '${r.id}', ${s ? `'${s.id}'` : "NULL"}, ${a.lat}, ${a.lng})`)));
console.log(`INSERT INTO public.service_areas (id, region, side, lat, lng) VALUES\n${rows.join(",\n")}\nON CONFLICT (id) DO UPDATE SET region = excluded.region, side = excluded.side, lat = excluded.lat, lng = excluded.lng;`);
