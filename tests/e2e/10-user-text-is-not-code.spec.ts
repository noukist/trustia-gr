// =============================================================
// tests/e2e/10-user-text-is-not-code.spec.ts
// =============================================================
// Until December 2026 a professional could put a script in the bio and
// it ran for everyone who opened the profile, with their sign-in.
// =============================================================

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures";
import { jsonLdText } from "../../lib/json-ld";

test("a script in the text of a user stays text", async ({ page }) => {
  const bio  = `Γεια </script><script>window.ranFromBio = true</script><!-- <script>`;
  const text = jsonLdText({ description: bio });

  await page.setContent(`<script type="application/ld+json">${text}</script><p>end</p>`);
  expect(await page.evaluate(() => "ranFromBio" in window)).toBe(false);
  // Search engines still read exactly what the professional wrote
  expect(JSON.parse(await page.locator("script").first().textContent() ?? "").description).toBe(bio);
});

test("no page writes raw JSON into a script tag", () => {
  const files = execFileSync("git", ["ls-files", "app", "components"], { encoding: "utf8" }).split("\n").filter((f) => f.endsWith(".tsx"));
  expect(files.length).toBeGreaterThan(50);
  for (const file of files) {
    expect(readFileSync(file, "utf8"), `${file}: use jsonLdText() from lib/json-ld.ts`).not.toMatch(/__html:\s*JSON\.stringify/);
  }
});
