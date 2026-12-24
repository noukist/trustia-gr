// =============================================================
// ops/backup/backup.mjs: one encrypted file with everything in it
// =============================================================
//   node ops/backup/backup.mjs <folder>
//
// Settings: BACKUP_DB_URL, BACKUP_API_URL, BACKUP_SERVICE_KEY,
//           BACKUP_PUBLIC_KEY (age1…: can only lock, never open)
//
// Inside: the database (public and private), the sign-in accounts with
// their locked passwords, and every uploaded file. Left out: who is
// signed in right now, so everyone signs in again after a restore.
//
// It only reads. The plain copy lives in a private temporary folder
// and is removed at the end, also when something fails.
// =============================================================
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { counts, database, die, each, fileUrl, settings, shape } from "./lib.mjs";

const out = process.argv[2];
if (!out) die("Say where: node ops/backup/backup.mjs <folder>");
const [dbUrl, api, key, lock] = settings("BACKUP_DB_URL", "BACKUP_API_URL", "BACKUP_SERVICE_KEY", "BACKUP_PUBLIC_KEY");
if (!/^age1[0-9a-z]+$/.test(lock)) die("BACKUP_PUBLIC_KEY must be the public half of the key (age1…)");

const work = mkdtempSync(join(tmpdir(), "trustia-backup-"));
// A stopped run must not leave the plain copy behind either
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { rmSync(work, { recursive: true, force: true }); process.exit(1); });

try {
  const db = database(dbUrl, work);
  const sesame = { apikey: key, Authorization: `Bearer ${key}` };
  // A weaker key would quietly leave the private files out: it must see every bucket
  const buckets = await fetch(`${api.replace(/\/$/, "")}/storage/v1/bucket`, { headers: sesame }).then((r) => (r.ok ? r.json() : []));
  if (buckets.length !== Number(db.sql("SELECT count(*) FROM storage.buckets"))) throw new Error("BACKUP_SERVICE_KEY does not open all the files.");

  console.log("1/3 Database and accounts");
  const facts = {
    made: new Date().toISOString(), from: db.host, api: api.replace(/\/$/, ""), counts: counts(db), shape: shape(db),
    extensions: db.json(`SELECT extname AS name, n.nspname AS schema FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE extname <> 'plpgsql'`),
    // Three things that pg_dump leaves out when it is asked for some schemas only
    jobs: scheduledJobs(db),
    published: db.json(`SELECT pubname, format('%I.%I', schemaname, tablename) AS t FROM pg_publication_tables WHERE schemaname IN ('public', 'private') AND pubname = 'supabase_realtime'`),
    events: db.json(`SELECT format('CREATE EVENT TRIGGER %I ON %s%s EXECUTE FUNCTION %s();', evtname, evtevent,
        CASE WHEN evttags IS NULL THEN '' ELSE ' WHEN TAG IN (' || (SELECT string_agg(quote_literal(x), ', ') FROM unnest(evttags) x) || ')' END, evtfoid::regproc) AS sql
      FROM pg_event_trigger e JOIN pg_proc p ON p.oid = e.evtfoid WHERE p.pronamespace::regnamespace::text IN ('public', 'private')`),
    files: db.json(`SELECT bucket_id AS bucket, name, owner_id AS owner, created_at AS created, metadata->>'mimetype' AS type, metadata->>'cacheControl' AS cache FROM storage.objects ORDER BY 1, 2`),
  };
  db.run("pg_dump", ["-Fc", "--no-owner", "-n", "public", "-n", "private", "-n", "auth", "-n", "storage",
    // Of auth and storage only the data named in restore.mjs is needed. Codes and open sessions never leave the database
    ...["auth.sessions", "auth.refresh_tokens", "auth.one_time_tokens", "auth.flow_state", "auth.audit_log_entries", "auth.mfa_challenges", "auth.mfa_amr_claims", "auth.oauth*", "storage.objects"]
      .map((t) => `--exclude-table-data=${t}`), "-f", "/backup/database.dump"]);

  console.log(`2/3 Files: ${facts.files.length}`);
  mkdirSync(join(work, "files"));
  const gone = new Set();
  await each(facts.files, async (file, i) => {
    const res = await fetch(fileUrl(api, file), { headers: sesame });
    // Deleted a moment ago, or a row whose file was already lost. Anything else is a fault and stops the backup
    if (res.status === 404 || (res.status === 400 && /not.?found/i.test(await res.clone().text()))) { gone.add(i); return; }
    if (!res.ok) throw new Error(`${file.bucket}/${file.name}: answer ${res.status}`);
    writeFileSync(join(work, "files", String(i)), Buffer.from(await res.arrayBuffer()));
  });
  if (gone.size) console.warn(`    ! ${gone.size} files could not be read and are not in the backup: ${[...gone].map((i) => `${facts.files[i].bucket}/${facts.files[i].name}`).join(", ")}`);
  facts.files = facts.files.map((f, i) => ({ ...f, at: gone.has(i) ? null : String(i) }));
  writeFileSync(join(work, "facts.json"), JSON.stringify(facts));

  console.log("3/3 Locking");
  mkdirSync(out, { recursive: true });
  const target = join(resolve(out), `trustia-${facts.made.slice(0, 16).replace(":", "")}.tar.gz.age`);
  const r = spawnSync("bash", ["-c", 'set -o pipefail; tar -cz -C "$1" . | age -r "$2" -o "$3"', "-", work, lock, target], { encoding: "utf8" });
  if (r.status !== 0) { rmSync(target, { force: true }); throw new Error(`Locking failed: ${r.stderr}`); }
  console.log(`✓ ${target} (${(statSync(target).size / 1e6).toFixed(1)} MB)`);
} catch (e) {
  console.error("\n✗ No backup was made. " + e.message);
  process.exitCode = 1;
} finally {
  rmSync(work, { recursive: true, force: true });
}

/** The clock of the bookings and any later one. Not every database has it */
function scheduledJobs(db) {
  if (db.sql("SELECT to_regclass('cron.job') IS NULL") === "t") return [];
  return db.json("SELECT jobname AS name, schedule, command FROM cron.job WHERE active AND jobname IS NOT NULL");
}
