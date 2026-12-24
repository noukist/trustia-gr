// =============================================================
// ops/backup/restore.mjs: brings a backup back, in an EMPTY project
// =============================================================
//   node ops/backup/restore.mjs <file.age> <secret key file> [--practice]
//
// Settings: RESTORE_DB_URL, RESTORE_API_URL, RESTORE_SERVICE_KEY
//
// It never writes over anything: a project that already has tables or
// accounts is refused. To bring back one deleted thing, restore in a
// new project and copy that thing from there.
//
// --practice: without what calls the outside world (pg_net) or runs by
// itself (the clock). For trying a backup without emailing real people.
//
// At the end it compares the result with what the backup saw.
// =============================================================
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { counts, database, die, each, fileUrl, settings, shape } from "./lib.mjs";

const practice = process.argv.includes("--practice");
const [file, secret] = process.argv.slice(2).filter((a) => a !== "--practice");
if (!file || !secret) die("Use: node ops/backup/restore.mjs <file.age> <secret key file> [--practice]");
for (const f of [file, secret]) if (!existsSync(f)) die(`Not found: ${f}`);
const [dbUrl, api, key] = settings("RESTORE_DB_URL", "RESTORE_API_URL", "RESTORE_SERVICE_KEY");
const quote = (s) => `'${String(s).replaceAll("'", "''")}'`;

/** What of the dump goes in, in this order. The rest of auth and storage belongs to Supabase and is there already */
function choose(list) {
  const lines = list.split("\n").filter((l) => /^\d+;/.test(l));
  const what = (l) => l.replace(/^\d+; \d+ \d+ /, "");
  const own = lines.filter((l) => {
    const w = what(l);
    // Ours on their tables: the access rules of the files, and the trigger that greets a new account
    if (/^(POLICY storage objects|TRIGGER auth users) /.test(w)) return true;
    if (/^[A-Z ]+ (- )?(SCHEMA )?(auth|storage) /.test(w)) return false;
    // Every project has this schema. The defaults of other roles are not ours to set
    if (/^(SCHEMA - public|COMMENT - SCHEMA public) /.test(w)) return false;
    return !w.startsWith("DEFAULT ACL ") || w.endsWith(" postgres");
  });
  // These tables are already tied to each other, so the order matters
  const data = ["auth users", "auth identities", "auth mfa_factors", "storage buckets"]
    .flatMap((t) => lines.filter((l) => what(l).startsWith(`TABLE DATA ${t} `)));
  const at = own.findIndex((l) => what(l).startsWith("TABLE DATA "));
  return [...own.slice(0, at), ...data, ...own.slice(at)];
}

const work = mkdtempSync(join(tmpdir(), "trustia-restore-"));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { rmSync(work, { recursive: true, force: true }); process.exit(1); });

try {
  console.log("1/5 Opening the backup");
  const opened = spawnSync("bash", ["-c", 'set -o pipefail; age -d -i "$1" "$2" | tar -xz -C "$3"', "-", secret, file, work], { encoding: "utf8" });
  if (opened.status !== 0) throw new Error(`It does not open. Wrong key or damaged file. ${opened.stderr.trim()}`);
  const facts = JSON.parse(readFileSync(join(work, "facts.json"), "utf8"));
  console.log(`    From ${facts.made}, ${facts.counts["auth.users"]} accounts, ${facts.files.length} files`);

  const db = database(dbUrl, work);
  const used = db.sql(`SELECT (SELECT count(*) FROM pg_tables WHERE schemaname IN ('public', 'private')) + (SELECT count(*) FROM auth.users) + (SELECT count(*) FROM storage.objects)`);
  if (used !== "0") throw new Error("This project is not empty. A backup goes only into a new, empty project, so nothing was changed.");

  console.log("2/5 Preparing");
  const extensions = facts.extensions.filter((e) => !(practice && e.name === "pg_net"));
  db.sql(extensions.map((e) => `CREATE EXTENSION IF NOT EXISTS "${e.name}" ${e.schema === "pg_catalog" ? "" : `WITH SCHEMA "${e.schema}"`};`).join("\n") + `
    -- A new project gives everyone rights on every new table and function.
    -- Without this, what we had closed would come back open. The backup sets the same defaults again at its end.
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated, service_role;`);

  console.log("3/5 Database and accounts");
  writeFileSync(join(work, "list"), choose(db.run("pg_restore", ["-l", "/backup/database.dump"])).join("\n") + "\n");
  // All of it or nothing
  db.run("pg_restore", ["--single-transaction", "--exit-on-error", "--no-owner", "-L", "/backup/list", "-d", "postgres", "/backup/database.dump"]);
  db.sql([
    ...facts.events.map((e) => e.sql),
    ...facts.published.map((p) => `ALTER PUBLICATION ${p.pubname} ADD TABLE ${p.t};`),
    ...(practice ? [] : facts.jobs.map((j) => `SELECT cron.schedule(${quote(j.name)}, ${quote(j.schedule)}, ${quote(j.command)});`)),
    "NOTIFY pgrst, 'reload schema';",
  ].join("\n"));

  const files = facts.files.filter((f) => f.at !== null);
  console.log(`4/5 Files: ${files.length}`);
  const failed = [];
  await each(files, async (f) => {
    const res = await fetch(fileUrl(api, f), {
      method: "POST", body: readFileSync(join(work, "files", f.at)),
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": f.type ?? "application/octet-stream", ...(f.cache ? { "Cache-Control": f.cache } : {}) },
    });
    if (!res.ok) failed.push(`${f.bucket}/${f.name}: ${await res.text()}`);
  });
  if (failed.length) throw new Error(`${failed.length} files did not go in:\n${failed.slice(0, 10).join("\n")}`);
  // Whose file it is and since when. The access rules look at the owner
  if (files.length)
    db.sql(files.map((f) => `UPDATE storage.objects SET owner_id = ${f.owner ? quote(f.owner) : "NULL"}, created_at = ${quote(f.created)} WHERE bucket_id = ${quote(f.bucket)} AND name = ${quote(f.name)};`).join("\n"));

  // The rows of the photos hold the full address of the old project. The triggers sleep
  // meanwhile, or the change would write history and tell people that something happened
  const address = api.replace(/\/$/, "");
  if (facts.api !== address)
    db.sql(`BEGIN; SET LOCAL session_replication_role = replica;
      DO $move$ DECLARE c record; BEGIN
        FOR c IN SELECT table_schema s, table_name t, column_name n, format_type(a.atttypid, a.atttypmod) AS type
          FROM information_schema.columns i JOIN pg_attribute a ON a.attrelid = format('%I.%I', table_schema, table_name)::regclass AND a.attname = column_name
          JOIN pg_class k ON k.oid = a.attrelid AND k.relkind = 'r'
          WHERE table_schema IN ('public', 'private') AND is_generated = 'NEVER' AND data_type IN ('text', 'character varying', 'ARRAY', 'jsonb', 'json')
        LOOP
          EXECUTE format('UPDATE %I.%I SET %I = replace(%I::text, %L, %L)::%s WHERE strpos(%I::text, %L) > 0',
            c.s, c.t, c.n, c.n, ${quote(facts.api + "/")}, ${quote(address + "/")}, c.type, c.n, ${quote(facts.api + "/")});
        END LOOP;
      END $move$; COMMIT;`);

  console.log("5/5 Comparing with what the backup saw");
  const now = { shape: new Set(shape(db)), counts: counts(db) }, then = new Set(facts.shape);
  // Left out on purpose when practising
  const expected = (line) => practice && /^(clock\t|extension\tpg_net\t)/.test(line);
  const differences = [
    ...[...then].filter((l) => !now.shape.has(l) && !expected(l)).map((l) => `missing: ${l}`),
    ...[...now.shape].filter((l) => !then.has(l)).map((l) => `extra:   ${l}`),
    ...Object.entries(facts.counts).filter(([t, n]) => now.counts[t] !== n).map(([t, n]) => `rows:    ${t} had ${n}, has ${now.counts[t]}`),
  ];
  if (differences.length) throw new Error(`The data is in, but ${differences.length} things differ:\n${differences.slice(0, 40).join("\n")}`);
  console.log(`✓ All the same: ${then.size} parts of the database, ${Object.values(facts.counts).reduce((a, b) => a + b, 0)} rows, ${files.length} files.`);
} catch (e) {
  console.error("\n✗ " + e.message);
  process.exitCode = 1;
} finally {
  rmSync(work, { recursive: true, force: true });
}
