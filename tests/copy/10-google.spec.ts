// =============================================================
// tests/copy/10-google.spec.ts: what search engines are told
// =============================================================
// Codes Γ1-Γ5. Read from the page as the server sends it, the way a
// search engine does. The rules live in lib/seo.ts and lib/areaPages.ts.
// =============================================================
import { test, expect } from "@playwright/test";
import { pro, root } from "./lib";

const WWW  = "https://www.trustia.gr";
const SITE = process.env.COPY_SITE_URL ?? "http://localhost:3100";
/** Without cookies, like a search engine: the site remembers the last language */
const read = async (path: string) => (await fetch(SITE + path, { headers: { "Accept-Language": "el" } })).text();
const PUBLIC = ["/", "/services", "/professionals", "/professionals/pricing", "/how-it-works", "/contact", "/reviews-policy", "/register", "/register/professional"];

async function head(path: string) {
  const html = await read(path);
  const one = (pattern: RegExp) => html.match(pattern)?.[1] ?? "";
  return {
    html,
    title:       one(/<title>([^<]*)<\/title>/),
    description: one(/<meta name="description" content="([^"]*)"/),
    canonical:   one(/<link rel="canonical" href="([^"]*)"/),
    robots:      one(/<meta name="robots" content="([^"]*)"/),
    card:        one(/<meta property="og:image" content="([^"]*)"/),
  };
}

test("Γ1 every public page has its own title and description, in both languages", async () => {
  const titles = new Set<string>(), descriptions = new Set<string>();
  const paths = PUBLIC.flatMap((p) => [p, p === "/" ? "/en" : `/en${p}`]);
  for (const path of paths) {
    const page = await head(path);
    expect(page.title, path).toContain("Trustia.gr");
    expect(page.description.length, path).toBeGreaterThan(40);
    expect(page.robots, path).toBe("");
    expect(page.card, path).toContain("/api/og");
    titles.add(page.title); descriptions.add(page.description);
  }
  expect(titles.size).toBe(paths.length);
  expect(descriptions.size).toBe(paths.length);
});

test("Γ2 every page names the address that answers, never the one that forwards", async () => {
  for (const path of [...PUBLIC, "/terms", "/plumber/kavala", "/services?category=plumber"]) {
    const page = await head(path);
    expect(page.canonical.replace(/\/$/, ""), path).toBe(`${WWW}${path}`.replace(/\/$/, ""));
    expect(page.html.includes("https://trustia.gr"), path).toBe(false);
  }
  expect(await read("/robots.txt")).toContain(`${WWW}/sitemap.xml`);
});

test("Γ3 the sitemap holds only pages that may be listed", async () => {
  const xml = await read("/sitemap.xml");
  const addresses = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1].replaceAll("&amp;", "&"));
  expect(addresses.length).toBeGreaterThan(PUBLIC.length);
  for (const address of addresses) {
    expect(address.startsWith(WWW), address).toBe(true);
    const page = await head(address.slice(WWW.length) || "/");
    expect(page.robots, address).not.toContain("noindex");
    expect(page.canonical.replace(/\/$/, ""), address).toBe(address.replace(/\/$/, ""));
  }
});

test("Γ4 a category without enough real professionals, and any filter, stay out", async () => {
  for (const path of ["/services?category=plumber", "/services?category=plumber&page=2", "/services?category=no-such-thing", "/login"])
    expect((await head(path)).robots, path).toContain("noindex");
});

test("Γ5 a made-up professional stays out of Google, a real one does not", async () => {
  const real = await pro("pro");
  const demoId = "d0000000-0000-4000-8000-00000000abcd";
  const { data: row } = await root.from("professionals").select("*").eq("id", real.id).single();
  const { error } = await root.from("professionals").insert({
    ...row, id: demoId, user_id: null, slug: "demo-gia-google", first_name: "Δοκιμή", last_name: "Γκουγκλ", review_count: 9999, email: "demo.google@trustia.test",
  });
  expect(error).toBeNull();
  try {
    const demo = await head("/professional/demo-gia-google");
    expect(demo.robots).toContain("noindex");
    expect(demo.html.includes('"@type":"LocalBusiness"')).toBe(false);
    expect((await read("/sitemap.xml")).includes("demo-gia-google")).toBe(false);
    // In a list, search engines may not quote the name
    expect(/data-nosnippet="true"[\s\S]{0,3000}Γκουγκλ/.test((await head("/services?category=plumber")).html)).toBe(true);
    expect((await head(`/professional/${row!.slug}`)).robots).toBe("");
  } finally {
    await root.from("professionals").delete().eq("id", demoId);
  }
});
