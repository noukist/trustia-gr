// =============================================================
// scripts/new-brand.mjs: the same site under another name
// =============================================================
//   node scripts/new-brand.mjs brands/lamprio ../lamprio
//
// Writes a NEW folder with a copy of the site that carries the name,
// addresses and contact details of brands/<brand>/brand.json. This folder is
// never touched, so Trustia cannot change by accident.
//
// Why a copy and not a setting read by every page: a buyer gets their own
// code, database and hosting anyway, and this way a text written tomorrow is
// covered too, without anybody having to remember a rule.
//
//   1. copies every file that git tracks, except our own papers (SKIP)
//   2. takes out the parts that the buyer leaves out (scripts/parts.mjs)
//   3. writes the new name wherever ours stands
//   4. puts the files of brands/<brand>/files on top (logo, pictures, texts)
//   5. searches the result for anything of ours that is left, and stops with
//      an error if there is any
//   6. lists what only a person can do (keys, accounts, pictures)
// =============================================================
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PARTS } from "./parts.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Our own papers and old drafts: not part of what a buyer gets */
const SKIP = [/^brands\//, /^docs\//, /^old_.*\.txt$/, /\.docx$/, /^(CLAUDE|AGENTS|README)\.md$/, /^scripts\/(new-brand|check-brands|parts|part-bookings)\.mjs$/, /^vercel\.json$/];

/** Pictures that show our name or our house, as pixels: text cannot replace them */
const PICTURES = [/^public\/email\//, /^public\/brand\//, /^public\/logo\//, /^app\/favicon\.ico$/];

function die(message) { console.error(`\n✗ ${message}`); process.exit(1); }

/** brand.json, with every field there and in a shape that the code can carry */
export function readBrand(folder) {
  const b = JSON.parse(readFileSync(join(folder, "brand.json"), "utf8"));
  const wrong = [];
  const need = (ok, text) => { if (!ok) wrong.push(text); };
  need(/^[a-z][a-z0-9]*$/.test(b.id ?? ""), "id: small Latin letters and digits only, it becomes part of names in the code");
  need(b.name?.trim() && !/["'`\\<>${}|]/.test(b.name), "name: missing, or has a character that would break the code");
  need(b.siteName?.trim() && !/["'`\\<>${}|]/.test(b.siteName), "siteName: missing, or has a character that would break the code");
  need(/^(?!www\.)[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(b.domain ?? ""), "domain: like example.gr, without www");
  for (const k of ["info", "support"]) need(/^[^\s@"'<>]+@[a-z0-9.-]+$/.test(b.email?.[k] ?? ""), `email.${k}: an email address`);
  for (const k of ["el", "en"]) need(b.place?.[k]?.trim(), `place.${k}: city and country`);
  for (const k of ["instagram", "facebook", "tiktok"]) need(/^https:\/\/[^\s"']+$/.test(b.social?.[k] ?? ""), `social.${k}: a full https address`);
  need(b.company?.trim() && !/["\\]/.test(b.company), "company: who receives the money");
  if (b.supabase) need(/^[a-z]{20}$/.test(b.supabase), "supabase: the 20 letters in the address of the project");
  need(!/trustia/i.test(JSON.stringify(b)), "the new brand must not contain our name");
  for (const p of b.without ?? []) need(Object.hasOwn(PARTS, p), `without: "${p}" is not one of ${Object.keys(PARTS).join(", ")}`);
  if (wrong.length) die(`${join(folder, "brand.json")}\n  - ${wrong.join("\n  - ")}`);
  return b;
}

/** From the most exact to the most general: the first rule that fits wins */
function rules(b) {
  const pascal = b.id[0].toUpperCase() + b.id.slice(1); // inside names such as proTrustiaNote
  return [
    ["https://instagram.com/trustia.gr", b.social.instagram],
    ["https://facebook.com/trustia.gr",  b.social.facebook],
    ["https://tiktok.com/@trustia.gr",   b.social.tiktok],
    ["paypal.me/trustiagr",              `paypal.me/${b.paypal || b.id}`],
    ["info@trustia.gr",                  b.email.info],
    ["support@trustia.gr",               b.email.support],
    ["Trustia.gr ΙΚΕ",                   b.company],
    ["Θεσσαλονίκη, Ελλάδα",              b.place.el],
    ["Thessaloniki, Greece",             b.place.en],
    // The email function obeys only the Vercel project named here
    ["noukists-projects",                b.vercel?.team    || "SET-VERCEL-TEAM"],
    ["prj_i4783yYXbLiBJRtsV7E6J4GchdJc", b.vercel?.project || "SET-VERCEL-PROJECT"],
    ["myiiwppwmrlfqsjwzrxj",             b.supabase        || "SET-SUPABASE-PROJECT"],
    [/(?<=[A-Za-z0-9_])Trustia|Trustia(?=[A-Za-z0-9_])/g, pascal],
    ["Trustia.gr", b.siteName],
    ["TRUSTIA.GR", b.siteName.toUpperCase()],
    ["trustia.gr", b.domain],
    ["trustia\\.gr", b.domain.replaceAll(".", "\\.")], // inside a regular expression
    ["Trustia",    b.name],
    ["TRUSTIA",    b.name.toUpperCase()],
    ["trustia",    b.id],
  ];
}

const indent = (line) => line.length - line.trimStart().length;
const COMMENT = /^\s*(\/\/|\{?\/\*)/;

/** Last line of the block that opens at `start`, found by how far in it stands. -1: it does not close */
function blockEnd(lines, start) {
  const deep = indent(lines[start]);
  if (/^\.\w/.test(lines[start + 1]?.trim() ?? "")) { // a chain of calls has no closing line
    let i = start + 1;
    while (lines[i + 1]?.trim() && indent(lines[i + 1]) > deep) i++;
    return i;
  }
  if (!lines[start + 1]?.trim() || indent(lines[start + 1]) <= deep) return start; // one line
  for (let i = start + 1; i < lines.length; i++) {
    if (!lines[i].trim() || indent(lines[i]) > deep) continue;
    if (indent(lines[i]) < deep) return -1;
    if (/^(<\/|\/>|[)\]}])/.test(lines[i].trim()) && !/[({[]$/.test(lines[i])) return i;
  }
  return -1;
}

/** The text without a block, and how many such blocks there were */
function dropBlock(text, piece, inside) {
  const lines = text.split("\n");
  let n = 0;
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].includes(piece)) continue;
    let open = i;
    while (COMMENT.test(lines[open])) open++;
    const end = blockEnd(lines, open);
    if (inside && (end < 0 || !lines.slice(open, end + 1).join("\n").includes(inside))) continue;
    // A larger block may hold the right one: only the smallest is meant
    if (inside && lines.slice(open + 1, end + 1).some((l, k) => l.includes(piece) &&
      lines.slice(open + 1 + k, blockEnd(lines, open + 1 + k) + 1).join("\n").includes(inside))) continue;
    if (end < 0) return { n: -1, text };
    lines.splice(i, end - i + 1);
    if (!lines[i]?.trim() && !lines[i - 1]?.trim()) lines.splice(i, 1); // not two empty lines
    n++; i--;
  }
  return { n, text: lines.join("\n") };
}

/** The last migration of a copy: nobody signed in reaches what was left out. Stops if a name is wrong */
const closingMigration = ({ functions, tables, noRows }) => `-- =============================================================
-- 998: what is not part of this site is closed
-- =============================================================
-- Tables and functions stay, so that a part can be added later. Nobody who
-- signs in can call or write them. The site's own server key still can.
-- =============================================================
DO $$
DECLARE
  f text; found regprocedure; n int;
BEGIN
  FOREACH f IN ARRAY ARRAY[${functions.map((x) => `'${x}'`).join(", ")}]::text[] LOOP
    n := 0;
    FOR found IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = f LOOP
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', found);
      n := n + 1;
    END LOOP;
    IF n = 0 THEN RAISE EXCEPTION 'no function %', f; END IF;
  END LOOP;
END $$;
${tables.map((t) => `REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.${t} FROM anon, authenticated;`).join("\n")}
${noRows.map((t) => `
-- Other functions may still write to ${t}: the row is dropped, they go on
CREATE OR REPLACE FUNCTION private.no_rows_${t}() RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $$ BEGIN RETURN NULL; END $$;
DROP TRIGGER IF EXISTS trg_no_rows ON public.${t};
CREATE TRIGGER trg_no_rows BEFORE INSERT ON public.${t} FOR EACH ROW EXECUTE FUNCTION private.no_rows_${t}();
`).join("")}`;

/** Its proof, for the full check of the copy. 42501: the database says "permission denied" */
const closingTest = ({ calls, tables }) => `// What is not part of this site is closed in the database too, even for an admin
import { test, expect, dbAs } from "./lib";

const CALLS: [string, Record<string, unknown>][] = ${JSON.stringify(calls)};
const TABLES = ${JSON.stringify(tables)};

test("Β9 functions and tables of the missing parts refuse everybody", async () => {
  for (const who of ["admin", "pro", "customer"] as const) {
    const c = await dbAs(who);
    for (const [name, args] of CALLS) expect((await c.rpc(name, args)).error?.code, \`\${who} \${name}\`).toBe("42501");
    for (const table of TABLES) expect((await c.from(table).insert({})).error?.code, \`\${who} \${table}\`).toBe("42501");
  }
});
`;

/** Files of our code without the parts that were left out: path → text. Throws when a page has changed since */
function withoutParts(ids, files) {
  const texts = new Map(), gone = new Set();
  const stop = (id, message) => { throw new Error(`part "${id}": ${message}`); };
  const read = (id, file) => {
    if (!files.includes(file)) stop(id, `${file} is not there any more. Look at scripts/parts.mjs`);
    return texts.get(file) ?? readFileSync(join(root, file), "utf8");
  };
  const times = (id, file, found, wanted, piece) => {
    if (found !== wanted) stop(id, found < 0 ? `the block does not close in ${file}: ${piece}` : `found ${found} times instead of ${wanted} in ${file}: ${piece}`);
  };
  const count = (text, piece) => text.split(piece).length - 1;
  for (const id of ids) {
    const part = PARTS[id];
    for (const path of part.remove ?? []) {
      const hit = files.filter((f) => f === path || f.startsWith(path + "/"));
      if (!hit.length) stop(id, `${path} is not there any more. Look at scripts/parts.mjs`);
      hit.forEach((f) => gone.add(f));
    }
    for (const [file, piece, inside, wanted = 1] of part.drop ?? []) {
      const r = dropBlock(read(id, file), piece, inside);
      times(id, file, r.n, wanted, piece);
      texts.set(file, r.text);
    }
    for (const [file, piece, wanted = 1] of part.dropLines ?? []) {
      const lines = read(id, file).split("\n"), left = lines.filter((line) => !line.includes(piece));
      times(id, file, lines.length - left.length, wanted, piece);
      texts.set(file, left.join("\n"));
    }
    for (const [file, from, to] of part.edits ?? []) {
      const text = read(id, file);
      times(id, file, count(text, from), 1, from);
      texts.set(file, text.replace(from, () => to));
    }
    for (const [language, words] of Object.entries(part.texts ?? {})) {
      const file = `messages/${language}.json`, all = JSON.parse(read(id, file));
      for (const [key, value] of Object.entries(words)) {
        const path = key.split("."), last = path.pop();
        const group = path.reduce((o, k) => o?.[k], all);
        if (typeof group?.[last] !== "string") stop(id, `${file} has no text "${key}" any more`);
        group[last] = value;
      }
      texts.set(file, JSON.stringify(all, null, 2) + "\n");
    }
  }
  // Last, so that two parts may touch the same file: one changes it, the other takes its place
  for (const id of ids) {
    for (const [file, blocks] of Object.entries(PARTS[id].keepOnly ?? {})) {
      const lines = read(id, file).split("\n");
      const kept = blocks.map((piece) => {
        const at = lines.findIndex((l) => l.includes(piece)), end = at < 0 ? -1 : blockEnd(lines, at);
        if (end < 0) stop(id, `not found, or does not close, in ${file}: ${piece}`);
        return lines.slice(at, end + 1).join("\n");
      }).join("\n\n");
      // Of the imports only what the kept blocks speak of
      const imports = lines.filter((l) => /^import .* from /.test(l)).flatMap((l) => {
        const [, names, from] = l.match(/^import \{(.*)\} from (.*)$/) ?? [];
        const used = (names ?? "").split(",").map((n) => n.trim()).filter((n) => n && new RegExp(`\\b${n.replace(/^type /, "")}\\b`).test(kept));
        return used.length ? [`import { ${used.join(", ")} } from ${from}`] : [];
      });
      texts.set(file, [...(lines.some((l) => l.startsWith('"use client"')) ? ['"use client";', ""] : []), ...imports, "", kept, ""].join("\n"));
    }
    for (const [file, text] of Object.entries(PARTS[id].replace ?? {})) { read(id, file); texts.set(file, text); }
    for (const [file, text] of Object.entries(PARTS[id].add ?? {})) {
      if (files.includes(file)) stop(id, `${file} exists already, so it cannot be added`);
      texts.set(file, text);
    }
  }
  const closed = ids.map((id) => PARTS[id].close ?? {});
  if (closed.some((c) => c.functions || c.tables)) {
    const calls = closed.flatMap((c) => Object.entries(c.functions ?? {})), tables = closed.flatMap((c) => c.tables ?? []);
    texts.set("supabase/migrations/998_closed_parts.sql", closingMigration({ functions: calls.map(([name]) => name), tables, noRows: closed.flatMap((c) => c.noRows ?? []) }));
    texts.set("tests/copy/91-closed-parts.spec.ts", closingTest({ calls, tables }));
  }
  return { texts, gone };
}

const isText = (bytes) => !bytes.subarray(0, 8000).includes(0);
const listFiles = (dir, base = "") => readdirSync(join(dir, base), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? listFiles(dir, join(base, e.name)) : [join(base, e.name)]));

/** `without` is for the check, which tries every part */
export function build(brandFolder, out, without) {
  const b = readBrand(brandFolder);
  const leftOut = without ?? b.without ?? [];
  if (existsSync(out) && readdirSync(out).length) die(`${out} is not empty. Give a new folder, so that nothing is overwritten.`);
  const change = (text) => rules(b).reduce((t, [from, to]) => t.replaceAll(from, () => to), text);

  const files = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" })
    .split("\0").filter((f) => f && existsSync(join(root, f)) && !SKIP.some((s) => s.test(f)));
  const { texts, gone } = withoutParts(leftOut, files);
  const written = new Set();
  let changed = 0;
  for (const file of new Set([...files, ...texts.keys()])) {
    if (gone.has(file)) continue;
    const bytes = texts.has(file) ? Buffer.from(texts.get(file)) : readFileSync(join(root, file));
    const target = join(out, change(file));
    mkdirSync(dirname(target), { recursive: true });
    if (isText(bytes)) {
      const before = bytes.toString("utf8"), after = change(before);
      if (after !== before) changed++;
      writeFileSync(target, after);
    } else writeFileSync(target, bytes);
    written.add(change(file));
  }

  const own = join(brandFolder, "files");
  const replaced = existsSync(own) ? listFiles(own) : [];
  if (replaced.length) cpSync(own, out, { recursive: true });

  // Read again what was written: the check must not trust the rules above
  const left = [], numbers = /trustia|noukist|prj_i4783|myiiwppw/i;
  for (const file of new Set([...written, ...replaced])) {
    if (numbers.test(file)) left.push(`${file} (the name of the file)`);
    const bytes = readFileSync(join(out, file));
    if (!isText(bytes)) continue;
    const text = bytes.toString("utf8");
    if (/^(app|components|lib|supabase\/functions)\//.test(file))
      for (const id of leftOut) if (PARTS[id].gone?.test(text)) left.push(`${file} still has code of "${id}"`);
    text.split("\n").forEach((line, i) => { if (numbers.test(line)) left.push(`${file}:${i + 1}: ${line.trim().slice(0, 100)}`); });
  }

  const pictures = [...written].filter((f) => PICTURES.some((p) => p.test(f)) && !replaced.includes(f));
  const hands = [
    ...(pictures.length ? [`${pictures.length} pictures still show our logo or house: ${pictures.join(", ")}`] : []),
    ...(replaced.includes("lib/brand.ts") ? [] : ["lib/brand.ts still draws our logo"]),
    ...(b.vercel?.project && b.vercel?.team ? [] : ["vercel.team and vercel.project in brand.json: until then the email function refuses every call from the site"]),
    ...(b.supabase ? [] : ["supabase in brand.json: the id of the buyer's own project"]),
    ...(b.paypal ? [] : ["paypal in brand.json, if payments are switched on"]),
    "the keys of the buyer's own Supabase, Vercel, Resend, Google and Stripe accounts",
    "the texts read naturally only if the new name is neuter in Greek («το Trustia», «στο Trustia»): read them once",
  ];
  return { brand: b, files: written.size, changed, replaced, left, hands, leftOut };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder, out] = process.argv.slice(2);
  if (!folder || !out) die("Use: node scripts/new-brand.mjs brands/<brand> <new folder>");
  const r = build(resolve(folder), resolve(out));
  console.log(`${r.brand.siteName}: ${r.files} files in ${resolve(out)}, the name changed in ${r.changed}, ${r.replaced.length} replaced by the brand's own.`);
  console.log(`Without: ${r.leftOut.map((id) => PARTS[id].name).join(", ") || "nothing, every part is in"}.`);
  if (r.left.length) die(`Something of ours is still in ${r.left.length} places:\n  ${r.left.join("\n  ")}`);
  console.log(`✓ Nothing of ours is left in the text.\n\nFor a person to do:\n  - ${r.hands.join("\n  - ")}`);
}
