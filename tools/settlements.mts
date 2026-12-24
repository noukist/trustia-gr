// =============================================================
// tools/settlements.mts
// =============================================================
//   npx tsx tools/settlements.mts GR.txt alternatenames-GR.txt
// Writes lib/settlements/data.json: every settlement of Greece with its
// position, from GeoNames (https://www.geonames.org, CC BY 4.0).
// The two files are GR.zip of
//   https://download.geonames.org/export/dump/
//   https://download.geonames.org/export/dump/alternatenames/
// Ids never change, so a newer file can replace the old one.
// =============================================================
import { readFileSync, writeFileSync } from "node:fs";
import { kmBetween } from "../lib/location";
import { soundWords, wrongLetters } from "../lib/search-words";

/** Inhabited, or part of a town. Not: abandoned, historical, monasteries */
const KINDS = new Set(["PPL", "PPLA", "PPLA2", "PPLA3", "PPLC", "PPLL", "PPLX", "PPLF", "PPLS"]);

/** Lived-in places that have no Greek name in GeoNames, written by hand */
const GREEK: Record<string, string> = {
  "6692641": "Άγιος Γεώργιος", "865238": "Ειρηνούπολη", "6692697": "Γεωργιούπολη", "255589": "Πέραμα", "263482": "Μπατσί",
  "256477": "Νέος Πύργος", "264258": "Άγιες Παρασκιές", "261071": "Καραϊσκάκης", "256678": "Καλλιθέα", "6697441": "Άρβη",
  "11903652": "Καμάρα", "11903632": "Δαματριά", "734803": "Παλαιοστάνη", "10227188": "Νιφορέικα", "735495": "Λαχανάς",
  "262488": "Φαρές", "260525": "Κατωμέρι", "264756": "Απολακκιά", "253919": "Σίγρι", "256311": "Όλυμπος", "11903653": "Τεμένια",
  "11694923": "Πανόραμα", "8063790": "Χάλκη", "253244": "Σταυρός", "253998": "Σεργούλα", "260713": "Καταφύγιο",
  "252574": "Τρωιαννάτα", "255129": "Πλάκα", "255746": "Παρασκευή", "11903630": "Παλιά Αμπέλια", "252163": "Βαθύ",
  "252598": "Τριποταμιά", "6692386": "Πέδι", "251368": "Γερόβρυση", "255675": "Πατσιανός", "251494": "Ξηρόκαμπος", "261216": "Κάμπος",
};

const lines = (file: string) => readFileSync(file, "utf8").trimEnd().split("\n").map((l) => l.split("\t"));
const greek = (text: string) => /[Ͱ-Ͽἀ-῿]/.test(text);
const sound = (text: string) => soundWords(text).join(" ");

const rows = lines(process.argv[2]);
/** Greek names of each id, the preferred first. Historical ones are left out */
const names = new Map<string, { name: string; preferred: boolean }[]>();
for (const [, id, language, name, preferred, , , historic] of lines(process.argv[3])) {
  if (historic === "1" || !greek(name) || !["el", ""].includes(language)) continue;
  names.set(id, [...(names.get(id) ?? []), { name: name.trim(), preferred: preferred === "1" }]);
}

const adminName = (row: string[], prefix: RegExp) => {
  const known = (names.get(row[0]) ?? []).map((n) => n.name);
  // Municipalities stand in the genitive: "Θέρμης", with or without "Δήμος"
  return (known.find((n) => prefix.test(n)) ?? known[0] ?? row[2]).replace(prefix, "").trim();
};
const municipality = new Map(rows.filter((r) => r[7] === "ADM3").map((r) => [r[12], adminName(r, /^(Δήμος|Δημος)\s+/)]));
const prefecture   = new Map(rows.filter((r) => r[7] === "ADM2").map((r) => [r[11], adminName(r, /^(Νομός|Νομαρχία|Περιφερειακή Ενότητα)\s+/)]));

interface Found { id: string; name: string; others: string[]; where: string; lat: number; lng: number; people: number }
const all: Found[] = rows.filter((r) => r[6] === "P" && KINDS.has(r[7])).flatMap((r) => {
  const latin = r[2], people = Number(r[14]);
  const known = [...(names.get(r[0]) ?? []), ...r[3].split(",").filter(greek).map((name) => ({ name, preferred: false }))];
  // Several Greek names: the preferred one, else the one that sounds like the main name ("Μεσημέρι", not "Μεσημέριον")
  const best = GREEK[r[0]] ?? [...known].sort((a, b) => Number(b.preferred) - Number(a.preferred)
    || wrongLetters(sound(a.name), sound(latin)) - wrongLetters(sound(b.name), sound(latin)))[0]?.name;
  /** What people say today, where the list also has it: "Τριάδι", not "Τριάδιον" */
  const today = best && known.map((k) => k.name).find((n) => /ον$/.test(best) && (n === best.slice(0, -1) || n === best.slice(0, -2)));
  if (!best && people === 0) return []; // a spot on the map that has no Greek name and nobody living there
  const name = today ?? best ?? latin, own = sound(name);
  const others = [...new Map(known.map((k) => [sound(k.name), k.name])).entries()].filter(([s]) => s !== own).map(([, n]) => n);
  const dimos = municipality.get(r[12]), nomos = prefecture.get(r[11]);
  const where = dimos ? `Δήμος ${dimos}` : nomos && greek(nomos) ? `Νομός ${nomos}` : "";
  return [{ id: r[0], name, others, where, lat: Math.round(Number(r[4]) * 1e4) / 1e4, lng: Math.round(Number(r[5]) * 1e4) / 1e4, people }];
}).sort((a, b) => b.people - a.people || Number(a.id) - Number(b.id));

// The same village twice, a little apart: the bigger one stays
const kept: Found[] = [];
const byName = new Map<string, Found[]>();
for (const p of all) {
  const same = byName.get(sound(p.name)) ?? [];
  if (same.some((s) => kmBetween(s.lat, s.lng, p.lat, p.lng) < 3)) continue;
  byName.set(sound(p.name), [...same, p]);
  kept.push(p);
}

const wheres = [...new Set(kept.map((p) => p.where))].sort();
const row = (p: Found) => [p.id, p.name, wheres.indexOf(p.where), p.lat, p.lng, p.people, p.others.join(",")].join("|");
writeFileSync("lib/settlements/data.json", `{\n"source": "GeoNames, https://www.geonames.org, CC BY 4.0",\n"where": ${JSON.stringify(wheres, null, 0)},\n"places": [\n${kept.map((p) => JSON.stringify(row(p))).join(",\n")}\n]\n}\n`);
console.log(`${kept.length} places, ${wheres.length} municipalities`);
console.log("No Greek name:", kept.filter((p) => !greek(p.name)).map((p) => `${p.id} ${p.name} ${p.people} (${p.where})`).slice(0, 60).join("; "), kept.filter((p) => !greek(p.name)).length);
