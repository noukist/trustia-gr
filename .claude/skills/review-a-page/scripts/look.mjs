#!/usr/bin/env node
// =============================================================
// Opens pages of the throwaway copy as different people and sizes,
// takes a picture of each and lists what a machine can see is wrong.
// =============================================================
//   look.mjs /services /pro/... --as visitor,customer,pro,admin --lang el,en --dark
//
// Without --as: visitor. Without --lang: el. Always phone (390) and computer (1280).
// Pictures: /tmp/trustia-look/. Needs the site of site.sh on port 3100.
// People: tests/local/people.mjs. It opens pages only; it presses nothing.
// =============================================================
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const SITE = "http://localhost:3100";
const OUT = "/tmp/trustia-look";
const SIZES = { phone: { width: 390, height: 844 }, computer: { width: 1280, height: 800 } };
const TALLEST = 3000; // of a picture; the checks still read the whole page
const AT_ONCE = 3;    // windows

const args = process.argv.slice(2);
const list = (name, otherwise) => { const i = args.indexOf(name); return i < 0 ? [otherwise] : args.splice(i, 2)[1].split(","); };
const people = list("--as", "visitor"), langs = list("--lang", "el");
const dark = args.includes("--dark");
const pages = args.filter((a) => a.startsWith("/"));
if (!pages.length) { console.error("Which pages? For example: look.mjs /services --as visitor,pro --lang el,en"); process.exit(1); }

const repo = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const { PEOPLE, PASSWORD } = await import(pathToFileURL(join(repo, "tests/local/people.mjs")));
for (const p of people) if (p !== "visitor" && !PEOPLE[p]) { console.error(`Nobody is called ${p}. There are: visitor, ${Object.keys(PEOPLE).join(", ")}`); process.exit(1); }
if (!(await fetch(SITE + "/login").catch(() => null))?.ok) { console.error("The site of the copy does not answer. Start it: test-on-a-copy/scripts/site.sh up"); process.exit(1); }

const chrome = process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium";
const browser = await chromium.launch(existsSync(chrome) ? { executablePath: chrome } : {});
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

/** One sign-in per person */
const base = { baseURL: SITE, locale: "el-GR", timezoneId: "Europe/Athens" };
const states = { visitor: { cookies: [], origins: [] } };
for (const p of people.filter((p) => p !== "visitor")) {
  const context = await browser.newContext(base);
  const page = await context.newPage();
  await page.goto("/login");
  await page.locator("input[type=email]").fill(PEOPLE[p].email);
  await page.locator("input[type=password]").fill(PASSWORD);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL((u) => !u.pathname.includes("/login"));
  states[p] = await context.storageState();
  await context.close();
}

/** Runs inside the page */
function inspect([lang, names]) {
  const found = [];
  const shown = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.opacity !== "0"; };
  const say = (e) => `<${e.tagName.toLowerCase()}> "${(e.innerText || e.getAttribute("placeholder") || e.getAttribute("href") || e.id || "").trim().replace(/\s+/g, " ").slice(0, 40)}"`;
  const some = (label, all) => { if (all.length) found.push(`${label} (${all.length}): ${[...new Set(all.map(say))].slice(0, 4).join(", ")}`); };
  const every = (q) => [...document.querySelectorAll(q)].filter(shown);

  const wide = document.documentElement.scrollWidth - innerWidth;
  if (wide > 1) {
    found.push(`the page scrolls sideways by ${wide}px`);
    some("reaches past the edge", every("body *").filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(-3));
  }
  const h1 = every("h1").length;
  if (h1 !== 1) found.push(`${h1} main headings (h1), should be 1`);
  some("picture that did not load", every("img").filter((i) => i.complete && !i.naturalWidth));
  some("field without a name", every("input:not([type=hidden]),select,textarea").filter((e) => !e.labels?.length && !e.getAttribute("aria-label") && !e.getAttribute("aria-labelledby")));
  some("button or link without a name", every("button,a[href]").filter((e) => !e.innerText.trim() && !e.getAttribute("aria-label") && !e.getAttribute("title") && !e.querySelector("img[alt]:not([alt='']),svg[aria-label]")));
  if (innerWidth < 500) some("smaller than 24px, hard to press", every("button,select,input:not([type=hidden])").filter((e) => Math.min(e.offsetWidth, e.offsetHeight) < 24 && !e.closest("label")));

  const lines = document.body.innerText.split("\n").map((l) => l.trim()).filter(Boolean);
  const text = (label, all) => { if (all.length) found.push(`${label} (${all.length}): ${[...new Set(all)].slice(0, 5).map((l) => `"${l.slice(0, 60)}"`).join(", ")}`); };
  // What professionals wrote themselves stays Greek, so this is a list to read, not a list of mistakes
  const nameless = (l) => names.reduce((rest, n) => rest.replaceAll(n, ""), l);
  if (lang === "en") text("Greek on an English page", lines.filter((l) => /[Α-Ωα-ωά-ώ]{3}/.test(nameless(l))));
  else text("speaks in the plural", lines.filter((l) => /(^|[^Α-ωά-ώ])(σας|εσείς|εσάς|παρακαλώ|(?!είστε)[Α-ωά-ώ]+(είτε|ήστε|άστε|έστε|ίστε|ξτε|ψτε|ύστε|νετε|ρετε))(?![Α-ωά-ώ])/i.test(l)));
  text("a name of the code, not a text", lines.filter((l) => /^[a-z]+([.][a-zA-Z]+)+$|\{[a-zA-Z]+\}|undefined|NaN|\[object/.test(l)));
  return found;
}

const jobs = pages.flatMap((path) => people.flatMap((who) => langs.flatMap((lang) => Object.keys(SIZES).map((size) => ({ path, who, lang, size })))));
const results = [];
async function look({ path, who, lang, size }) {
  const context = await browser.newContext({ ...base, viewport: SIZES[size], storageState: states[who], reducedMotion: "reduce" });
  if (dark) await context.addCookies([{ name: "theme", value: "dark", url: SITE }]);
  const page = await context.newPage();
  const found = [];
  page.on("pageerror", (e) => found.push(`error in the page: ${e.message.slice(0, 160)}`));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) found.push(`console: ${m.text().slice(0, 160)}`); });
  page.on("response", (r) => { if (r.status() >= 400 && r.url().startsWith("http://")) found.push(`${r.status()} ${r.url().slice(0, 120)}`); });
  const url = lang === "en" ? "/en" + (path === "/" ? "" : path) : path;
  const name = [path === "/" ? "home" : path.replace(/[^\w-]+/g, "_").replace(/^_|_$/g, ""), who, lang, size].join(".") + ".png";
  try {
    await page.goto(url, { waitUntil: "load" });
    await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
    const landed = new URL(page.url());
    if (landed.pathname + landed.search !== url) found.push(`sent to ${landed.pathname}${landed.search}`);
    found.push(...await page.evaluate(inspect, [lang, Object.values(PEOPLE).flatMap((p) => [p.name, p.name.split(" ")[0]])]));
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.screenshot({ path: join(OUT, name), fullPage: true, clip: { x: 0, y: 0, width: SIZES[size].width, height: Math.min(height, TALLEST) } });
  } catch (e) { found.push(`did not open: ${e.message.split("\n")[0]}`); }
  await context.close();
  results.push({ name, page: `${path} as ${who} in ${lang}`, size, found });
}
await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let job; (job = jobs.shift());) await look(job); }));
await browser.close();

// What shows on both sizes is written once, and people who see the same share a block
const blocks = new Map();
for (const page of new Set(results.map((r) => r.page).sort())) {
  const both = results.filter((r) => r.page === page);
  const lines = [...new Set(both.flatMap((r) => r.found))].map((f) => {
    const where = both.filter((r) => r.found.includes(f)).map((r) => r.size);
    return `    ${where.length === both.length ? "" : where.join() + ": "}${f}`;
  });
  const [, path, who, lang] = page.match(/^(.*) as (\S+) in (\S+)$/);
  const key = [path, lang, ...lines].join("\n");
  if (!blocks.has(key)) blocks.set(key, { path, lang, lines, who: [] });
  blocks.get(key).who.push(who);
}
for (const { path, lang, lines, who } of blocks.values())
  console.log([`${lines.length ? "✗" : "✓"} ${path} as ${who.join(", ")} in ${lang}`, ...lines].join("\n"));
console.log(`\n${results.length} pictures in ${OUT}/, named page.person.language.size.png. The list finds only what a machine can see: look at the pictures too.`);
