// =============================================================
// ops/backup/lib.mjs: shared by backup.mjs, restore.mjs and prove.mjs
// =============================================================
// The PostgreSQL programs run in Docker, so that their version always
// fits the database (17). Passwords travel only as environment
// variables: they never appear in a command line or in a message.
// =============================================================
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const IMAGE = process.env.PG_IMAGE ?? "postgres:17-alpine";
const SHAPE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "tests", "schema", "fingerprint.sql"), "utf8");

export function die(message) { console.error("\n✗ " + message); process.exit(1); }

/** The settings of a run come from the environment. All or nothing */
export function settings(...names) {
  const missing = names.filter((n) => !process.env[n]);
  if (missing.length) die(`Missing settings: ${missing.join(", ")} (see ops/backup/README.md)`);
  return names.map((n) => process.env[n]);
}

const here = (host) => ["localhost", "127.0.0.1"].includes(host);

/** A database: runs psql, pg_dump and pg_restore on it. `folder` is seen by them as /backup */
export function database(url, folder) {
  let u;
  try { u = new URL(url); } catch { die("The address of the database cannot be read. It looks like postgresql://user:password@host:5432/postgres"); }
  const env = {
    PGHOST: u.hostname, PGPORT: u.port || "5432", PGUSER: decodeURIComponent(u.username), PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: u.pathname.slice(1) || "postgres", PGSSLMODE: here(u.hostname) ? "prefer" : "require", PGCONNECT_TIMEOUT: "20",
  };
  const run = (program, args, input) => {
    const r = spawnSync("docker", ["run", "--rm", "-i", "--network", "host", ...Object.keys(env).flatMap((k) => ["-e", k]),
      ...(folder ? ["-v", `${folder}:/backup`] : []), "--entrypoint", program, IMAGE, ...args],
      { env: { ...process.env, ...env }, input, encoding: "utf8", maxBuffer: 1 << 30 });
    if (r.status !== 0) throw new Error(`${program}: ${(r.stderr || r.error?.message || "failed").trim().slice(0, 2000)}`);
    return r.stdout;
  };
  const sql = (text) => run("psql", ["-X", "-q", "-At", "-v", "ON_ERROR_STOP=1"], text).trim();
  return { host: u.hostname, run, sql, json: (query) => JSON.parse(sql(`SELECT coalesce(json_agg(x), '[]') FROM (${query}) x;`)) };
}

/** Tables, columns, rules, functions, rights, buckets: one line for each */
// PostgreSQL writes the brackets of a restored check a little differently, so there they do not count
export const shape = (db) => db.sql(SHAPE).split("\n").map((l) => (l.startsWith("constraint\t") ? l.replace(/[()]/g, "") : l));

/** How many rows every table has, and the accounts */
export function counts(db) {
  const tables = db.json(`SELECT format('%I.%I', schemaname, tablename) AS t FROM pg_tables
    WHERE schemaname IN ('public', 'private') OR (schemaname, tablename) IN (('auth', 'users'), ('auth', 'identities')) ORDER BY 1`);
  return Object.fromEntries(db.json(tables.map(({ t }) => `SELECT '${t}' AS t, count(*) AS n FROM ${t}`).join(" UNION ALL ")).map((r) => [r.t, r.n]));
}

/** One file of the storage. The path is escaped piece by piece */
export const fileUrl = (api, { bucket, name }) =>
  `${api.replace(/\/$/, "")}/storage/v1/object/${encodeURIComponent(bucket)}/${name.split("/").map(encodeURIComponent).join("/")}`;

/** Does the work for every item, a few at a time */
export async function each(items, work, together = 4) {
  const queue = items.entries();
  await Promise.all(Array.from({ length: together }, async () => { for (const [i, item] of queue) await work(item, i); }));
}
