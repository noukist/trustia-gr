// =============================================================
// tests/copy/90-outage.spec.ts: the database is away for a moment
// =============================================================
// Last on purpose: it stops the part of the copy that answers the site.
// A page that could not read must say so. "Not found" would be a lie to
// the visitor, and makes Google drop the profile (lib/supabase/must-read.ts).
// =============================================================
import { execFileSync } from "node:child_process";
import { API, expect, KEY, PEOPLE, root, test } from "./lib";

const REST = "supabase_rest_trustia-copy";
const docker = (...args: string[]) => execFileSync("docker", args, { stdio: "ignore" });

test("Β1 Όταν η βάση δεν απαντά, κανένα προφίλ δεν λέει «δεν βρέθηκε»", async ({ page, problems }) => {
  test.setTimeout(180_000); // supabase-js tries each read four times before it gives up
  const pro = Object.values(PEOPLE).find((p) => "pro" in p && p.pro)!;
  const { data } = await root.from("professionals").select("slug").eq("email", pro.email).single();
  const pages = [`/professional/${data!.slug}`, "/services?category=plumber"];

  docker("stop", "-t", "1", REST);
  try {
    for (const path of pages) {
      const answer = await page.goto(path, { timeout: 60_000, waitUntil: "commit" });
      expect(answer!.status(), `${path}: 500 means "come back later", 404 means "gone"`).toBe(500);
      await expect(page.getByRole("heading", { name: "Κάτι δεν πήγε καλά" })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole("button", { name: "Δοκίμασε ξανά" })).toBeVisible();
    }
  } finally {
    docker("start", REST);
    await expect.poll(async () => (await fetch(`${API}/rest/v1/categories?select=id&limit=1`, { headers: { apikey: KEY } }).catch(() => null))?.status, { timeout: 60_000 }).toBe(200);
  }
  problems.length = 0; // the 500s above are what this story asks for

  // Back again, and a profile that really does not exist still says so
  expect((await page.goto(pages[0]))!.status()).toBe(200);
  expect((await page.goto("/professional/kanenas-tetoios"))!.status()).toBe(404);
});
