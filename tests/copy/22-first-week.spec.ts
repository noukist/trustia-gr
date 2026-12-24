// The first week of a professional: who waits is said first, the account
// pages speak to them, and a new profile does not look like a bad one.
import { test, expect, root, must, cleanSlate, makeBooking, pro, day } from "./lib";

test.beforeEach(cleanSlate);

test("Ε30 whoever waits for an answer is the first thing in the dashboard", async ({ as }) => {
  const page = await as("pro2");
  const waiting = page.getByRole("region", { name: /Σε περιμέν/ });
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(waiting).toHaveCount(0);

  const b = await makeBooking("customer", "pro2");
  await page.reload();
  await expect(page.getByRole("region", { name: "Σε περιμένει ένας πελάτης" })).toBeVisible();
  await expect(waiting).toContainText("Απάντησε έως:");
  // Above the numbers, not below them
  expect((await waiting.boundingBox())!.y).toBeLessThan((await page.getByText("Κρατήσεις", { exact: true }).last().boundingBox())!.y);
  await waiting.getByRole("link").first().click();
  await expect(page).toHaveURL(new RegExp(`/bookings/${b.id}`));

  // The professional proposed another time: now the customer has to answer
  await must(root.from("bookings").update({ proposed_by: "professional", proposed_date: day(5) }).eq("id", b.id).select("id"));
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(waiting).toHaveCount(0);

  // The customer asks to move an agreed one: it waits for the professional again
  // (in two steps, because saying yes clears any proposal)
  await must(root.from("bookings").update({ status: "confirmed" }).eq("id", b.id).select("id"));
  await must(root.from("bookings").update({ proposed_by: "customer", proposed_date: day(6) }).eq("id", b.id).select("id"));
  await page.reload();
  await expect(waiting).toBeVisible();
});

test("Ε31 only whom it concerns, and no question about how a past job went", async ({ as }) => {
  await makeBooking("customer", "pro2", { status: "confirmed", booking_date: day(-1) });
  await makeBooking("customer", "pro2");
  const page = await as("pro2");
  await page.goto("/dashboard");
  await expect(page.getByRole("region", { name: "Σε περιμένει ένας πελάτης" }).getByRole("listitem")).toHaveCount(1);
  await expect(page.getByText("Έγινε η δουλειά;")).toHaveCount(0);
  const other = await as("pro3");
  await other.goto("/dashboard");
  await expect(other.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(other.getByRole("region", { name: /Σε περιμέν/ })).toHaveCount(0);
});

test("Ε32 many who wait: three by name and a link to the rest", async ({ as }) => {
  for (let i = 0; i < 5; i++) await makeBooking("customer", "pro2", { booking_date: day(3 + i) });
  const page = await as("pro2");
  await page.goto("/dashboard");
  const waiting = page.getByRole("region", { name: "Σε περιμένουν 5 πελάτες" });
  await expect(waiting.getByRole("listitem")).toHaveCount(3);
  await expect(waiting.getByRole("link", { name: "Δες τα όλα" })).toHaveAttribute("href", /tab=bookings/);
});

test("Ε33 no reviews yet is not a bad grade, and empty parts are left out", async ({ page }) => {
  const p = await pro("pro3");
  const before = await must(root.from("professionals").select("rating, review_count").eq("id", p.id).single());
  await must(root.from("portfolio_photos").delete().eq("professional_id", p.id).select("id"));
  try {
    await must(root.from("professionals").update({ rating: 0, review_count: 0 }).eq("id", p.id).select("id"));
    await page.goto(`/professional/${p.slug}`);
    await expect(page.getByText(/^(Νέο μέλος στο Trustia|Χωρίς κριτικές ακόμα)$/).first()).toBeVisible();
    await expect(page.getByText("0.0")).toHaveCount(0);
    await expect(page.getByRole("img", { name: /από 5 αστέρια/ })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /\(0\)/ })).toHaveCount(0);
  } finally {
    await must(root.from("professionals").update(before as object).eq("id", p.id).select("id"));
  }
});

test("Ε34 the account pages speak to a new professional", async ({ page }) => {
  const next = `?next=${encodeURIComponent("/register/professional")}`;
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto(`/login${next}`);
  const create = page.getByRole("link", { name: "Πρώτη φορά εδώ; Φτιάξε λογαριασμό" });
  await expect(create).toBeInViewport();
  await create.click();
  await expect(page.getByText("Μετά ολοκληρώνεις την εγγραφή σου")).toBeVisible();
  await expect(page.locator("main").getByRole("link", { name: /Εγγραφή ως επαγγελματίας|Εγγραφή επαγγελματία/ })).toHaveCount(0);
  // Anyone else sees the pages as they were
  await page.goto("/login");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(create).toHaveCount(0);

  // The answer after signing up is at the top of the screen, not under the fold
  await page.goto(`/register${next}`);
  await page.locator("input[type=email]").fill(`first-week-${Date.now()}@example.com`);
  for (const box of await page.locator("input[type=password]").all()) await box.fill("Trustia-2026!week");
  await page.locator("input[type=checkbox]").first().check();
  await page.locator("form button[type=submit]").click();
  await expect(page.getByRole("heading", { name: "Έλεγξε το email σου" })).toBeInViewport();
});
