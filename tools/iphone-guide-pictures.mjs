// =============================================================
// tools/iphone-guide-pictures.mjs: draws the pictures of the iPhone guide
// =============================================================
//   node tools/iphone-guide-pictures.mjs
// Writes public/guides/iphone/1.svg to 5.svg. One picture = one press, with
// a gold ring where to press. They are simple drawings on purpose: only what
// is pressed has words, in both languages, because the language of the phone
// may not be that of the site. No names, no photos.
//
// TO USE A REAL SCREENSHOT INSTEAD: put it in the same folder (cropped to
// 4:3, about 1280 wide, nothing personal in it) and write its name in
// lib/help/iphone-guide.ts. Nothing else changes.
// =============================================================
import { writeFileSync } from "node:fs";

const INK = "#1f2937", GREY = "#6b7280", LINE = "#d7dde2", TEAL = "#2A8F8F", GOLD = "#D4A039";
const text = (x, y, words, { size = 15, weight = 600, fill = INK, anchor = "start" } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${words}</text>`;
const box = (x, y, w, h, r, fill, more = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${more}/>`;
/** Words nobody needs to read */
const bar = (x, y, w, h = 8, fill = LINE) => box(x, y, w, h, h / 2, fill);
const ring = (x, y, w, h, r = h / 2) => box(x, y, w, h, r, "none", `stroke="${GOLD}" stroke-width="5"`);
const house = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s / 48})">${box(0, 0, 48, 48, 11, "#fff", `stroke="${LINE}"`)}<path d="M9 25 24 12l15 13v13H9z" fill="${TEAL}"/><path d="M20 38V28h8v10z" fill="${GOLD}"/></g>`;
const share = (x, y) => `<path d="M${x - 5} ${y - 2}h-4v13h18v-13h-4M${x} ${y + 5}v-15m-4.500 4 4.500-4.500 4.500 4.500" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
const plus = (x, y) => `${box(x - 10, y - 10, 20, 20, 5, "none", `stroke="${INK}" stroke-width="2"`)}<path d="M${x} ${y - 5}v10m-5-5h10" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`;
/** A phone cut at the top or the bottom, so that what matters is large */
const phone = (cut, inside) => {
  const y = cut === "top" ? -40 : 12;
  const h = cut === "both" ? 320 : cut === "top" ? 270 : 270;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240" font-family="-apple-system, 'Segoe UI', Roboto, Arial, sans-serif">
<defs><clipPath id="s"><rect x="34" y="${y + 6}" width="252" height="${h - 12}" rx="24"/></clipPath></defs>
<rect width="320" height="240" fill="#eaf4f3"/>${box(28, y, 264, h, 30, "#111827")}
<g clip-path="url(#s)">${box(34, y + 6, 252, h, 0, "#fff")}${inside}</g>
</svg>\n`;
};
const page = `${house(54, 18, 26)}${bar(90, 27, 74, 9, TEAL)}${bar(54, 62, 150, 11)}${bar(54, 84, 210)}${bar(54, 100, 190)}${bar(54, 116, 120)}`;
const row = (y, icon, en, el, line = true) =>
  `${icon}${text(88, y - 2, en)}${text(88, y + 14, el, { size: 11, weight: 500, fill: GREY })}${line ? `<path d="M88 ${y + 25}H262" stroke="${LINE}"/>` : ""}`;
const quiet = (y, w) => `${box(56, y - 8, 18, 18, 5, LINE)}${bar(88, y - 3, w)}<path d="M88 ${y + 20}H262" stroke="${LINE}"/>`;

const pictures = [
  // 1. The button with the lines, in the address bar of Safari. As on a real
  //    iPhone in December 2026: back, address with the lines on its left, tabs
  phone("top", `${page}${[46, 236].map((x) => box(x, 166, 38, 38, 19, "#9aa1a9")).join("")}${box(90, 166, 140, 38, 19, "#9aa1a9")}
    <path d="M68 178l-7 7 7 7M104 179h15M104 185h15M104 191h9" fill="none" stroke="#fff" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M250 189v-10h10M254 183h10v10h-10z" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>
    ${text(170, 190, "trustia.gr", { size: 14, weight: 500, fill: "#fff", anchor: "middle" })}${ring(90, 164, 42, 42)}`),
  // 2. Share, in the menu that opens
  phone("top", `${page}<rect x="34" y="0" width="252" height="240" fill="#111827" opacity=".18"/>
    ${box(48, 78, 224, 138, 20, "#fff")}${row(108, share(66, 108), "Share", "Κοινή χρήση")}${quiet(154, 110)}${quiet(190, 84)}${ring(52, 85, 216, 46, 14)}`),
  // 3. Far down in the long list
  phone("top", `${box(34, -10, 252, 250, 0, "#f7f8fa")}${quiet(28, 60)}${quiet(66, 120)}${quiet(104, 96)}
    ${row(148, plus(65, 148), "Add to Home Screen", "Προσθήκη στην οθόνη Αφετηρίας", false)}${ring(42, 125, 236, 48, 14)}
    <path d="M268 28v66m-6-7 6 7 6-7" fill="none" stroke="${GOLD}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    ${bar(110, 200, 100)}`),
  // 4. The switch stays on, then Add
  phone("bottom", `${box(34, 0, 252, 240, 0, "#f7f8fa")}${box(204, 28, 70, 40, 20, TEAL)}
    ${text(239, 46, "Add", { size: 14, fill: "#fff", anchor: "middle" })}${text(239, 60, "Προσθήκη", { size: 10, fill: "#fff", anchor: "middle" })}${ring(199, 23, 80, 50)}
    ${house(52, 84, 44)}${text(110, 104, "Trustia")}${text(110, 121, "trustia.gr", { size: 12, weight: 500, fill: GREY })}
    ${box(46, 146, 228, 56, 14, "#fff")}${text(58, 171, "Open as Web App", { size: 13 })}${text(58, 188, "Άνοιγμα ως εφαρμογής Ιστού", { size: 10, weight: 500, fill: GREY })}
    ${box(220, 160, 44, 27, 13.500, "#34a853")}<circle cx="250" cy="173.500" r="11" fill="#fff"/>`),
  // 5. The new icon on the Home Screen
  phone("bottom", `${box(34, 0, 252, 240, 0, "#cfe6e4")}${[0, 1, 2, 3].map((i) => box(54 + i * 56, 44, 42, 42, 11, "#fff", 'opacity=".6"')).join("")}
    ${[0, 2, 3].map((i) => box(54 + i * 56, 112, 42, 42, 11, "#fff", 'opacity=".6"')).join("")}${house(107, 109, 48)}
    ${text(131, 176, "Trustia", { size: 13, anchor: "middle" })}${ring(98, 100, 66, 84, 18)}`),
];
pictures.forEach((svg, i) => writeFileSync(new URL(`../public/guides/iphone/${i + 1}.svg`, import.meta.url), svg));
console.log(`${pictures.length} pictures written`);
