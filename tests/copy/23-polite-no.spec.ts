// A "no" with one press: the customer reads a polite, true sentence in their
// own language (migration 116), and "another day" is offered before the job is lost.
import { test, expect, root, must, cleanSlate, makeBooking, bookingStatus, customerId, day, dbAs, type Person } from "./lib";
import { notificationEmail } from "../../supabase/functions/send-notification-emails/template";

test.beforeEach(cleanSlate);

const note = async (who: Person) => must(root.from("notifications").select("title, body").eq("user_id", (await dbAs(who)).uid).eq("kind", "declined").single()) as Promise<{ title: string; body: string }>;

test("Ζ40 too far: one press, a polite sentence for the customer, and a hint about areas", async ({ as }) => {
  await must(root.from("customers").update({ language: "el" }).eq("id", await customerId("customer")).select("id"));
  const b = await makeBooking("customer", "pro2");
  const boss = await as("pro2");
  await boss.goto(`/bookings/${b.id}`);
  await boss.getByRole("button", { name: "Δεν μπορώ" }).click();
  await boss.getByRole("button", { name: /^Είναι μακριά για μένα/ }).click();
  await expect(boss.getByText("Εντάξει. Ειδοποιήσαμε τον πελάτη.")).toBeVisible();
  await expect(boss.getByRole("link", { name: /Διάλεξε τις περιοχές σου/ })).toHaveAttribute("href", /tab=areas/);
  expect(await bookingStatus(b.id)).toBe("declined");

  const sentence = "Ευχαριστώ για το αίτημα. Η περιοχή σου είναι μακριά για μένα.";
  expect((await note("customer")).body).toBe(sentence);
  const page = await as("customer");
  await page.goto(`/bookings/${b.id}`);
  await expect(page.getByText(sentence)).toBeVisible();
  await expect(page.getByText("Δεν υπάρχει διαθεσιμότητα:")).toHaveCount(0);
});

test("Ζ41 every answer reads the same on the page and in the notification, in both languages", async ({ as }) => {
  const id = await customerId("customer");
  const page = await as("customer");
  try {
    for (const language of ["el", "en"]) for (const reason of ["busy", "far", "other_work", null]) {
      await cleanSlate();
      // The site itself saves the language of the page that is open
      await page.goto(`${language === "en" ? "/en" : ""}/my-bookings`);
      await expect.poll(async () => (await must(root.from("customers").select("language").eq("id", id).single())).language).toBe(language);
      const b = await makeBooking("customer", "pro2");
      const { error } = await (await dbAs("pro2")).rpc("booking_action", { p_booking_id: b.id, p_action: "decline", p_reason: reason });
      expect(error).toBeNull();
      const { title, body } = await note("customer");
      await page.goto(`${language === "en" ? "/en" : ""}/bookings/${b.id}`);
      await expect(page.locator("blockquote")).toHaveText(body);
      expect(/[α-ω]/i.test(body), body).toBe(language === "el");
      expect(title).toMatch(language === "el" ? /δεν γίνεται αυτή τη φορά$/ : /can't take it on this time$/);
      const mail = notificationEmail({ title, body, link: `/bookings/${b.id}`, kind: "declined", details: { person: "Νίκος" } }, language === "en", { site: "https://example.com", demo: true });
      expect(mail.text).toContain(body);
    }
  } finally {
    await must(root.from("customers").update({ language: "el" }).eq("id", id).select("id"));
  }
});

test("Ζ42 another day comes first, and the request stays open", async ({ as }) => {
  const b = await makeBooking("customer", "pro2");
  const boss = await as("pro2");
  await boss.goto(`/bookings/${b.id}`);
  await boss.getByRole("button", { name: "Δεν μπορώ" }).click();
  const choices = boss.getByRole("group", { name: "Γιατί δεν μπορείς;" }).getByRole("button");
  await expect(choices.first()).toHaveText("Μπορώ άλλη μέρα ή ώρα");
  await choices.first().click();
  await expect(boss.getByLabel("Μέρα")).toBeVisible();
  expect(await bookingStatus(b.id)).toBe("pending");
});

test("Κ24 the professional never came: others are offered, not the same one again", async ({ as }) => {
  const b = await makeBooking("customer", "pro2", { status: "confirmed", booking_date: day(-1) });
  const { error } = await (await dbAs("customer")).rpc("booking_action", { p_booking_id: b.id, p_action: "not_happened", p_reason: "professional_absent" });
  expect(error).toBeNull();
  const page = await as("customer");
  for (const url of [`/bookings/${b.id}`, "/my-bookings"]) {
    await page.goto(url);
    await expect(page.getByRole("link", { name: "Δες όλους της κατηγορίας" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Κλείσε ξανά" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Στείλε/ })).toHaveCount(0); // that day is over
  }
  // It was the customer who was not there: the same one is fine
  await must(root.from("bookings").update({ cancel_reason: "customer_absent" }).eq("id", b.id).select("id"));
  await page.goto(`/bookings/${b.id}`);
  await expect(page.getByRole("link", { name: "Κλείσε ξανά" })).toBeVisible();
});
