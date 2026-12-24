// =============================================================
// tests/local/copy.mjs: a throwaway copy of Trustia on this computer
// =============================================================
//   node tests/local/copy.mjs start   build it from zero (needs Docker)
//   node tests/local/copy.mjs stop    remove it completely
//
// start: 1. an empty Supabase (database, sign-in, files, email catcher)
//        2. the tables as they are on live (db/010_live_tables.sql)
//        3. every migration after 017, in order. New ones are added by themselves.
//        4. lists and made-up people (db/020_seed.sql, people.mjs)
//        5. .env.copy with the addresses of the copy
// It never reads .env.local and has no way to reach the live project.
// =============================================================
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PASSWORD, PEOPLE } from "./people.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const SUPABASE = "supabase@3.8.0";
const DB = "supabase_db_trustia-copy";
const npx = process.platform === "win32" ? "npx.cmd" : "npx";

const cli = (...args) =>
  spawnSync(npx, ["--yes", SUPABASE, ...args, "--workdir", here], {
    encoding: "utf8", shell: process.platform === "win32",
    env: { SUPABASE_INTERNAL_IMAGE_REGISTRY: "docker.io", ...process.env, DO_NOT_TRACK: "1", SUPABASE_TELEMETRY_DISABLED: "1" },
  });

export function sql(text, ...flags) {
  return execFileSync("docker", ["exec", "-i", DB, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q", ...flags],
    { input: text, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
}

export function runFile(path) {
  try { sql(readFileSync(path, "utf8")); }
  catch (e) { throw new Error(`${path}\n${e.stderr ?? e.message}`); }
}

function die(message) { console.error("\n✗ " + message); process.exit(1); }

/** An empty Supabase of the same version as live. Also used by tests/schema/check.mjs. Returns its addresses and keys. */
export function emptySupabase() {
  if (spawnSync("docker", ["info"], { stdio: "ignore" }).status !== 0)
    die("Docker is not running. Open Docker Desktop, wait for it to say that it runs, and try again.");

  // The real sign-in emails, except that their buttons open the copy
  const templates = join(here, "supabase", "templates");
  mkdirSync(templates, { recursive: true });
  for (const name of ["confirm-signup.html", "reset-password.html"])
    writeFileSync(join(templates, name), readFileSync(join(root, "supabase", "templates", name), "utf8")
      .replace(/https:\/\/www\.trustia\.gr(?=\/(en\/)?auth\/)/g, "http://localhost:3100"));

  cli("stop", "--no-backup");
  const up = cli("start", "-x", "studio,imgproxy,logflare,vector,edge-runtime,supavisor,realtime,postgres-meta");
  if (up.status !== 0) die(up.stderr || up.stdout);
  const env = Object.fromEntries(
    cli("status", "-o", "env").stdout.split("\n").map((l) => l.match(/^(\w+)="?(.*?)"?$/)).filter(Boolean).map((m) => [m[1], m[2]]));
  if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(env.API_URL ?? "")) die("The copy has no local address: " + env.API_URL);
  return env;
}

export function removeCopy() { cli("stop", "--no-backup"); }

/**
 * Every file that makes the database, in the order it must run.
 * 010_live_tables.sql already holds what 001-017 and 019 did, except the three files named here.
 */
export function databaseFiles() {
  const migrations = join(root, "supabase", "migrations");
  const files = readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()
    .filter((f) => /^00[789]_/.test(f) || (Number(f.slice(0, 3)) >= 18 && !f.startsWith("019_")))
    .map((f) => join(migrations, f));
  const lists = files.findIndex((f) => f.includes("021_")); // the lists come before the migrations that change them
  return [join(here, "db", "010_live_tables.sql"), ...files.slice(0, lists), join(here, "db", "020_seed.sql"), ...files.slice(lists)];
}

async function start() {
  console.log("1/4 Empty database (the first time downloads about 2 GB)");
  const env = emptySupabase();

  console.log("2/4 Tables and migrations");
  databaseFiles().forEach(runFile);

  // The clock of the bookings (031) calls www.trustia.gr through pg_net. The copy must reach nobody.
  sql("DROP EXTENSION IF EXISTS pg_net CASCADE;");

  console.log("3/4 Made-up people");
  const auth = { apikey: env.SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SERVICE_ROLE_KEY}`, "Content-Type": "application/json" };
  const rows = [];
  for (const p of Object.values(PEOPLE)) {
    const res = await fetch(`${env.API_URL}/auth/v1/admin/users`, {
      method: "POST", headers: auth,
      body: JSON.stringify({ email: p.email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: p.name } }),
    });
    const user = await res.json();
    if (!user.id) die(`Account ${p.email}: ${JSON.stringify(user)}`);
    if (p.admin) rows.push(`INSERT INTO user_roles SELECT '${user.id}', id FROM roles WHERE name = 'admin';`);
    if (p.pro) rows.push(`
      WITH pro AS (
        INSERT INTO professionals (user_id, first_name, last_name, phone, email, category_id, tier, city, bio, price_text, status, profile_complete, booking_enabled, booking_mode, lat, lng)
        SELECT '${user.id}', '${p.pro.first}', '${p.pro.last}', '${p.pro.phone}', '${p.email}', id, tier, 'Αθήνα', 'Δοκιμαστικό προφίλ της κόπιας.', 'Από 30€', 'active', true, true, '${p.pro.mode}', 37.98, 23.72
        FROM categories WHERE id = '${p.pro.category}' RETURNING id, tier),
      sub AS (
        INSERT INTO subscriptions (professional_id, tier, plan_type, billing_plan, amount_paid, start_date, end_date, starts_at, ends_at, payment_status, total_amount, monthly_price)
        SELECT id, tier, 'annual', 'annual', 0, current_date, current_date + 180, now(), now() + interval '180 days', 'pending', 84, 7 FROM pro),
      slots AS (
        INSERT INTO availability_slots (professional_id, day_of_week, start_time, end_time) SELECT id, d, '09:00', '17:00' FROM pro, generate_series(0, 6) d)
      INSERT INTO professional_services (professional_id, name_el, name_en, duration_minutes, price)
      SELECT id, 'Επίσκεψη και έλεγχος', 'Visit and check', 60, 40 FROM pro;`);
  }
  sql(rows.join("\n"));

  // On live every trade starts by phone only (migration 180). Most stories need the bookings too,
  // so here they are open, except for cleaning (Anna, pro3): that one stays as a trade really starts
  sql("UPDATE categories SET online_booking = true WHERE id <> 'house-cleaning';");

  console.log("4/4 Settings for the site");
  writeFileSync(join(root, ".env.copy"), [
    "# Made by tests/local/copy.mjs. Addresses of the throwaway copy only.",
    `NEXT_PUBLIC_SUPABASE_URL=${env.API_URL}`,
    `NEXT_PUBLIC_SUPABASE_ANON_KEY=${env.ANON_KEY}`,
    `COPY_SERVICE_KEY=${env.SERVICE_ROLE_KEY}`,
    `COPY_MAIL_URL=http://127.0.0.1:54324`, "",
  ].join("\n"));
  console.log("\n✓ The copy is ready. Its emails: http://localhost:54324");
}

const command = process.argv[2];
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (command === "start") await start();
  else if (command === "stop") { removeCopy(); console.log("✓ The copy is gone."); }
  else die("Use: node tests/local/copy.mjs start | stop");
}
