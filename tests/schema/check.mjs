// =============================================================
// tests/schema/check.mjs: can the database be rebuilt from this repository?
// =============================================================
//   npm run check:schema                      compare a rebuilt database with live (needs Docker, 1-2 minutes)
//   npm run check:schema -- one-file out.sql  only write everything that makes the database in one file
//
// 1. an empty Supabase on this computer   2. the files, in the order they ran on live
// 3. its shape against tests/schema/live.tsv, the shape of live when it was last read
// 4. the migrations that are not on live yet must also run
//
// It never connects to live. After a migration runs on live: run fingerprint.sql
// there, put the answer in live.tsv and the number in live.json (supabase/README.md).
// =============================================================
import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { databaseFiles, emptySupabase, removeCopy, runFile, sql } from "../local/copy.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const live = JSON.parse(readFileSync(join(here, "live.json"), "utf8"));
const number = (file) => basename(file).slice(0, 3);
const waits = (file) => Number(number(file)) >= 18 && !live.applied.includes(number(file)) && !file.endsWith("020_seed.sql");

/** "kind<tab>name<tab>what it is" per line, as a Map */
const parts = (text) => new Map(text.trim().split("\n").map((line) => {
  const [kind, name, what = ""] = line.split("\t");
  return [`${kind}  ${name}`, what];
}));

function compare(want, have) {
  const lines = [];
  for (const [key, what] of want)
    if (!have.has(key)) lines.push(`only on live:      ${key}  ${what}`);
    else if (have.get(key) !== what) lines.push(`different:         ${key}\n    live:    ${what}\n    rebuilt: ${have.get(key)}`);
  for (const [key, what] of have) if (!want.has(key)) lines.push(`only when rebuilt: ${key}  ${what}`);
  return lines;
}

function check() {
  console.log("1/3 Empty database (the first time downloads about 2 GB)");
  emptySupabase();
  let ok = false;
  try {
    console.log("2/3 The database as it is on live");
    databaseFiles().filter((f) => !waits(f)).forEach(runFile);
    const want = parts(readFileSync(join(here, "live.tsv"), "utf8"));
    const differences = compare(want, parts(sql(readFileSync(join(here, "fingerprint.sql"), "utf8"), "-At")));
    if (differences.length) console.error(`\n✗ ${differences.length} differences from live (read ${live.read}):\n\n${differences.join("\n")}`);
    else console.log(`    ✓ All ${want.size} parts are the same as live (read ${live.read})`);

    console.log("3/3 The migrations that wait for live");
    for (const file of databaseFiles().filter(waits)) { runFile(file); console.log(`    ✓ ${basename(file)}`); }
    ok = differences.length === 0;
  } catch (e) {
    console.error("\n✗ " + e.message);
  } finally {
    if (!process.env.KEEP_COPY) removeCopy();
  }
  process.exit(ok ? 0 : 1);
}

/** For the day the project is lost, or a buyer starts a new one */
function oneFile(out) {
  if (!out) { console.error("Say where: npm run check:schema -- one-file out.sql"); process.exit(1); }
  const text = databaseFiles().map((f) => `-- ═══ ${basename(f)}\n${readFileSync(f, "utf8").trimEnd()}\n`).join("\n");
  writeFileSync(resolve(out), text);
  console.log(`✓ ${out}: ${databaseFiles().length} files. For an EMPTY Supabase project only.`);
}

if (process.argv[2] === "one-file") oneFile(process.argv[3]);
else check();
