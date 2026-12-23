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
//   2. writes the new name wherever ours stands
//   3. puts the files of brands/<brand>/files on top (logo, pictures, texts)
//   4. searches the result for anything of ours that is left, and stops with
//      an error if there is any
//   5. lists what only a person can do (keys, accounts, pictures)
// =============================================================
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Our own papers and old drafts: not part of what a buyer gets */
const SKIP = [/^brands\//, /^old_.*\.txt$/, /\.docx$/, /^(CLAUDE|AGENTS|README)\.md$/, /^scripts\/new-brand\.mjs$/, /^vercel\.json$/];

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
  need(!/trustia/i.test(JSON.stringify(b)), "the new brand must not contain our name");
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
    [/(?<=[A-Za-z0-9_])Trustia|Trustia(?=[A-Za-z0-9_])/g, pascal],
    ["Trustia.gr", b.siteName],
    ["TRUSTIA.GR", b.siteName.toUpperCase()],
    ["trustia.gr", b.domain],
    ["Trustia",    b.name],
    ["TRUSTIA",    b.name.toUpperCase()],
    ["trustia",    b.id],
  ];
}

const isText = (bytes) => !bytes.subarray(0, 8000).includes(0);
const listFiles = (dir, base = "") => readdirSync(join(dir, base), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? listFiles(dir, join(base, e.name)) : [join(base, e.name)]));

export function build(brandFolder, out) {
  const b = readBrand(brandFolder);
  if (existsSync(out) && readdirSync(out).length) die(`${out} is not empty. Give a new folder, so that nothing is overwritten.`);
  const change = (text) => rules(b).reduce((t, [from, to]) => t.replaceAll(from, () => to), text);

  const files = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" })
    .split("\0").filter((f) => f && existsSync(join(root, f)) && !SKIP.some((s) => s.test(f)));
  const written = new Set();
  let changed = 0;
  for (const file of files) {
    const bytes = readFileSync(join(root, file));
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
    bytes.toString("utf8").split("\n").forEach((line, i) => { if (numbers.test(line)) left.push(`${file}:${i + 1}: ${line.trim().slice(0, 100)}`); });
  }

  const pictures = [...written].filter((f) => PICTURES.some((p) => p.test(f)) && !replaced.includes(f));
  const hands = [
    ...(pictures.length ? [`${pictures.length} pictures still show our logo or house: ${pictures.join(", ")}`] : []),
    ...(replaced.includes("lib/brand.ts") ? [] : ["lib/brand.ts still draws our logo"]),
    ...(b.vercel?.project && b.vercel?.team ? [] : ["vercel.team and vercel.project in brand.json: until then the email function refuses every call from the site"]),
    ...(b.paypal ? [] : ["paypal in brand.json, if payments are switched on"]),
    "the keys of the buyer's own Supabase, Vercel, Resend, Google and Stripe accounts",
    "the texts read naturally only if the new name is neuter in Greek («το Trustia», «στο Trustia»): read them once",
  ];
  return { brand: b, files: written.size, changed, replaced, left, hands };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder, out] = process.argv.slice(2);
  if (!folder || !out) die("Use: node scripts/new-brand.mjs brands/<brand> <new folder>");
  const r = build(resolve(folder), resolve(out));
  console.log(`${r.brand.siteName}: ${r.files} files in ${resolve(out)}, the name changed in ${r.changed}, ${r.replaced.length} replaced by the brand's own.`);
  if (r.left.length) die(`Our name is still in ${r.left.length} places:\n  ${r.left.join("\n  ")}`);
  console.log(`✓ Nothing of ours is left in the text.\n\nFor a person to do:\n  - ${r.hands.join("\n  - ")}`);
}
