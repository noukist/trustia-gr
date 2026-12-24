// =============================================================
// ops/backup/prove.mjs: does a backup really come back?
// =============================================================
//   npm run check:backup      (needs Docker and age, about 3 minutes)
//
// 1. a throwaway copy with made-up people, a booking, a review, files
// 2. backup.mjs   3. the copy is destroyed, a new empty project starts
// 4. restore.mjs  5. people sign in with the old password, files are the
// same byte by byte, what was closed is still closed
//
// Never touches the live project: every address is on this computer.
// =============================================================
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { PASSWORD, PEOPLE } from "../../tests/local/people.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", ".."), local = join(root, "tests", "local");
const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const box = mkdtempSync(join(tmpdir(), "trustia-prove-"));
const said = [];
const ok = (text) => { said.push(text); console.log(`  ✓ ${text}`); };

function node(file, args, env = {}) {
  const r = spawnSync(process.execPath, [join(root, file), ...args], { env: { ...process.env, ...env }, encoding: "utf8", cwd: root });
  return { code: r.status, text: r.stdout + r.stderr };
}
const must = (r) => { assert.equal(r.code, 0, r.text); return r.text; };
function supabase(...args) {
  return spawnSync("npx", ["--yes", "supabase@3.8.0", ...args, "--workdir", local], {
    encoding: "utf8", env: { SUPABASE_INTERNAL_IMAGE_REGISTRY: "docker.io", ...process.env, DO_NOT_TRACK: "1", SUPABASE_TELEMETRY_DISABLED: "1" } });
}
const sql = (text) => {
  const r = spawnSync("docker", ["exec", "-i", "supabase_db_trustia-copy", "psql", "-U", "postgres", "-qAt", "-v", "ON_ERROR_STOP=1"], { input: text, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr); return r.stdout.trim();
};
const leftovers = () => readdirSync(tmpdir()).filter((f) => /^trustia-(backup|restore)-/.test(f));
const before = leftovers();

try {
  console.log("A copy with made-up people and files");
  must(node("tests/local/copy.mjs", ["start"]));
  const env = Object.fromEntries(readFileSync(join(root, ".env.copy"), "utf8").split("\n").filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
  const API = env.NEXT_PUBLIC_SUPABASE_URL, SECRET = env.COPY_SERVICE_KEY;
  assert.match(API, /^http:\/\/(127\.0\.0\.1|localhost):/);
  const client = (key) => createClient(API, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const service = client(SECRET);
  const signIn = async (person) => {
    const c = client(env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    const { data, error } = await c.auth.signInWithPassword({ email: PEOPLE[person].email, password: PASSWORD });
    return { c, uid: data.user?.id, error };
  };

  const nikos = await signIn("pro"), maria = await signIn("customer");
  const picture = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const files = [["avatars", `${nikos.uid}/my photo (1).png`, picture, "image/png"], ["invoices", `${nikos.uid}/a.pdf`, Buffer.from("%PDF-1.4 made up"), "application/pdf"]];
  // The person puts the photo, as on the site, so that it has an owner
  assert.equal((await nikos.c.storage.from("avatars").upload(files[0][1], picture, { contentType: "image/png" })).error, null);
  assert.equal((await service.storage.from("invoices").upload(files[1][1], files[1][2], { contentType: "application/pdf" })).error, null);
  sql(`INSERT INTO bookings (customer_id, professional_id, customer_name, booking_date, booking_mode, status)
       SELECT c.id, p.id, 'Μαρία «Πελάτη»', current_date + 3, 'date', 'pending' FROM customers c, professionals p WHERE c.user_id = '${maria.uid}' AND p.user_id = '${nikos.uid}';`);
  const owners = () => sql("SELECT string_agg(bucket_id || name || coalesce(owner_id, '-') || created_at, E'\\n' ORDER BY name, bucket_id) FROM storage.objects");
  // The site keeps the full address of a photo. "localhost" is the old project here and "127.0.0.1" the new one
  const OLD = "http://localhost:54321", NEW = "http://127.0.0.1:54321";
  sql(`UPDATE professionals SET avatar_url = '${OLD}/storage/v1/object/public/avatars/x.png' WHERE user_id = '${nikos.uid}'`);
  const facts = { bookings: sql("SELECT json_agg(b ORDER BY id) FROM bookings b"), owners: owners() };

  console.log("Backup");
  const secret = join(box, "key.txt"), wrong = join(box, "wrong.txt");
  for (const f of [secret, wrong]) assert.equal(spawnSync("age-keygen", ["-o", f]).status, 0);
  const lock = readFileSync(secret, "utf8").match(/age1\w+/)[0];
  const from = { BACKUP_DB_URL: DB, BACKUP_API_URL: OLD, BACKUP_SERVICE_KEY: SECRET, BACKUP_PUBLIC_KEY: lock };
  const text = must(node("ops/backup/backup.mjs", [box], from));
  const file = join(box, readdirSync(box).find((f) => f.endsWith(".age")));
  assert.ok(!text.includes(SECRET) && !text.includes("postgres:postgres"));
  const locked = readFileSync(file);
  assert.ok(locked.subarray(0, 21).toString().startsWith("age-encryption.org/v1") && !locked.includes(PEOPLE.customer.email));
  ok("one locked file, no key in the messages");
  const refused = node("ops/backup/backup.mjs", [box], { ...from, BACKUP_SERVICE_KEY: "wrong" });
  assert.equal(refused.code, 1); assert.equal(readdirSync(box).filter((f) => f.endsWith(".age")).length, 1);
  ok("with a wrong key it fails aloud and leaves no half backup");

  const to = { RESTORE_DB_URL: DB, RESTORE_API_URL: NEW, RESTORE_SERVICE_KEY: SECRET };
  const full = node("ops/backup/restore.mjs", [file, secret, "--practice"], to);
  assert.equal(full.code, 1); assert.match(full.text, /not empty/);
  assert.equal(sql("SELECT json_agg(b ORDER BY id) FROM bookings b"), facts.bookings);
  ok("a project with data in it is refused and stays as it was");

  console.log("Everything is lost. A new, empty project");
  supabase("stop", "--no-backup");
  const up = supabase("start", "-x", "studio,imgproxy,logflare,vector,edge-runtime,supavisor,realtime,postgres-meta");
  assert.equal(up.status, 0, up.stderr);
  assert.equal(sql("SELECT (SELECT count(*) FROM auth.users) + (SELECT count(*) FROM pg_tables WHERE schemaname = 'public')"), "0");
  const closed = node("ops/backup/restore.mjs", [file, wrong, "--practice"], to);
  assert.equal(closed.code, 1); assert.match(closed.text, /does not open/);
  ok("another key does not open it");

  console.log("Restore");
  console.log(must(node("ops/backup/restore.mjs", [file, secret, "--practice"], to)).replace(/^/gm, "    "));
  await new Promise((r) => setTimeout(r, 3000)); // the API reads the new tables
  assert.equal(sql("SELECT json_agg(b ORDER BY id) FROM bookings b"), facts.bookings);
  assert.equal(owners(), facts.owners);
  ok("the booking and the owners of the files are the same");
  for (const [bucket, name, bytes] of files) {
    const { data, error } = await service.storage.from(bucket).download(name);
    assert.equal(error, null); assert.ok(Buffer.from(await data.arrayBuffer()).equals(bytes));
  }
  ok("the files are the same, byte by byte");
  assert.equal(sql(`SELECT avatar_url FROM professionals WHERE user_id = '${nikos.uid}'`), `${NEW}/storage/v1/object/public/avatars/x.png`);
  ok("the addresses of the photos point to the new project");
  const again = await signIn("pro");
  assert.equal(again.error, null); assert.equal(again.uid, nikos.uid);
  assert.equal((await again.c.from("bookings").select("id")).data.length, 1);
  assert.equal((await signIn("pro2")).error, null);
  ok("people sign in with the password they had and see their own bookings");
  const stranger = client(env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  assert.equal(((await stranger.from("bookings").select("id")).data ?? []).length, 0);
  assert.notEqual((await stranger.storage.from("invoices").download(files[1][1])).error, null);
  ok("a stranger still sees no booking and no invoice");
  const fresh = await service.auth.admin.createUser({ email: "neos@trustia.test", password: PASSWORD, email_confirm: true });
  assert.equal(fresh.error, null);
  assert.equal(sql(`SELECT count(*) FROM customers WHERE user_id = '${fresh.data.user.id}'`), "1");
  ok("a new account works as before");
  assert.deepEqual(leftovers(), before);
  ok("no unlocked copy is left on the computer");
  console.log(`\n✓ The backup comes back: ${said.length} of ${said.length} checks`);
} catch (e) {
  console.error("\n✗ " + (e.message ?? e));
  process.exitCode = 1;
} finally {
  if (!process.env.KEEP_COPY) supabase("stop", "--no-backup");
  rmSync(box, { recursive: true, force: true });
}
