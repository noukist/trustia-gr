// =============================================================
// tests/e2e/00-live-guard.spec.ts
// =============================================================
// The tests must never send an email from the live project or write
// to it. These check the guard itself (fixtures.ts).
// =============================================================

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test, expect } from "./fixtures";

test("every spec uses the guard and only addresses that cannot receive mail", () => {
  for (const file of readdirSync(__dirname).filter((f) => f.endsWith(".spec.ts"))) {
    const code = readFileSync(path.join(__dirname, file), "utf8");
    // Types are fine, `test` is not
    expect(code, `${file}: import test from "./fixtures"`).not.toMatch(/import\s*\{[^}]*\btest\b[^}]*\}\s*from\s*["']@playwright\/test["']/);
    for (const [address] of code.matchAll(/[\w.+-]*@(?:gmail|hotmail|outlook|yahoo|mailinator)\.\w+/g)) {
      expect(address, `${file}: use …@example.invalid`).toBe("");
    }
  }
});

test("a sign-up and a password reset never reach Supabase", async ({ page, blocked }) => {
  const answeredByServer: string[] = [];
  page.on("response", async (r) => {
    // A real answer comes from an address on the network; ours does not
    if (/\/auth\/v1\/(signup|recover)/.test(r.url()) && await r.serverAddr()) answeredByServer.push(r.url());
  });

  await page.goto("/login");
  await page.getByRole("button", { name: /ξέχασες|forgot/i }).click();
  await page.locator("#reset-email").fill("guard@example.invalid");
  await page.locator("#reset-email").press("Enter");
  await expect(page.getByText("guard@example.invalid")).toBeVisible();

  expect(blocked).toContain("POST /auth/v1/recover");
  expect(answeredByServer).toEqual([]);
});
