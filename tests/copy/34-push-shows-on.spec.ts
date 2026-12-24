// Once notifications are on, nobody is asked again: every place says that they
// are on, at once and when the person comes back. Found by Stathi, 24 December.
import { devices, type Page } from "@playwright/test";
import { pretendPush } from "./pretend-push";
import { test, expect, root, must, cleanSlate, dbAs, makeBooking, signIn, watch, PEOPLE, type Person } from "./lib";

const QUESTION = /Να σου (στείλουμε|έρχεται) ειδοποίηση|Να μαθαίνεις αμέσως/;
const ON_HERE  = "Οι ειδοποιήσεις είναι ανοιχτές σε αυτή τη συσκευή";
const ON_ELSEWHERE = "Οι ειδοποιήσεις σου είναι ήδη ανοιχτές σε άλλη συσκευή";
const question = (page: Page) => page.getByRole("heading", { name: QUESTION });
const theSwitch = (page: Page) => page.getByRole("switch", { name: "Ειδοποιήσεις σε αυτή τη συσκευή" });

const clean = async () => { await must(root.from("push_devices").delete().not("id", "is", null).select("id")); };
test.beforeEach(async () => {
  await cleanSlate(); await clean();
  await must(root.from("push_keys").upsert({ one: true, public_key: "B".repeat(87), private_key: "copy" }, { onConflict: "one", ignoreDuplicates: true }).select("one"));
});
test.afterEach(clean);

/** For pictures: PUSH_PICTURES=<folder> */
const picture = async (page: Page, name: string) => { if (process.env.PUSH_PICTURES) await page.screenshot({ path: `${process.env.PUSH_PICTURES}/${name}.png` }); };

const saveDevice = async (who: Person, address: string) => must((await dbAs(who)).rpc("save_push_device", {
  p_endpoint: address, p_p256dh: "A".repeat(87), p_auth: "b".repeat(22),
}).then((r) => ({ data: true, error: r.error })));

type Opened = { page: Page; close: () => Promise<void> };
/** A signed-in person on a device with the pretend push service */
async function on(browser: import("@playwright/test").Browser, baseURL: string | undefined, problems: string[], who: Person, device: "computer" | "iPhone" | "icon" = "computer"): Promise<Opened> {
  const { defaultBrowserType: _engine, ...as } = devices[device === "iPhone" ? "iPhone 13" : device === "icon" ? "Pixel 7" : "Desktop Chrome"];
  const context = await browser.newContext({ ...as, baseURL, locale: "el-GR", timezoneId: "Europe/Athens" });
  if (device !== "iPhone") await pretendPush(context);
  if (device === "icon") await context.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q) => q.includes("display-mode: standalone") ? { ...real(q), matches: true, media: q, addEventListener() {}, removeEventListener() {} } as MediaQueryList : real(q);
  });
  const page = await context.newPage();
  watch(page, problems);
  await signIn(page, PEOPLE[who].email);
  await page.waitForURL((u) => !u.pathname.includes("login"));
  return { page, close: () => context.close() };
}

for (const { who, name } of [{ who: "customer", name: "customer, on the page of the booking" }, { who: "pro2", name: "professional, on the dashboard" }] as const)
  test(`Ψ1 ${name}: the question becomes "on" after the press, and stays so`, async ({ browser, baseURL, problems }) => {
    const booking = await makeBooking("customer", "pro2");
    const { page, close } = await on(browser, baseURL, problems, who);
    const at = who === "customer" ? `/bookings/${booking.id}` : "/dashboard";
    await page.goto(at);
    await expect(question(page)).toBeVisible();
    await page.getByRole("button", { name: "Ναι, ειδοποίησέ με" }).click();
    await expect(page.getByText("Έτοιμο!")).toBeVisible();
    await expect(question(page)).toHaveCount(0);

    await page.goto(at);
    await expect(page.getByText(ON_HERE)).toBeVisible();
    await picture(page, `on-${who}`);
    await expect(question(page)).toHaveCount(0);

    // The link leads to the switch, which is on; off again brings the question back
    await page.goto(at);
    await page.getByRole("link", { name: "Ρυθμίσεις ειδοποιήσεων" }).click();
    await expect(theSwitch(page)).toBeChecked();
    await expect(theSwitch(page)).toBeInViewport();
    await theSwitch(page).click();
    await expect(page.getByText("Έκλεισαν σε αυτή τη συσκευή.")).toBeVisible();
    await page.goto(at);
    await expect(question(page)).toBeVisible();

    // English last: the site remembers the language of the last page
    await page.getByRole("button", { name: "Ναι, ειδοποίησέ με" }).click();
    await expect(page.getByText("Έτοιμο!")).toBeVisible();
    await page.goto(`/en${at}`);
    await expect(page.getByText("Notifications are on for this device")).toBeVisible();
    await close();
  });

for (const { who, at } of [{ who: "customer", at: "/my-bookings" }, { who: "pro2", at: "/dashboard?tab=bookings" }] as const)
  test(`Ψ2 opened from the icon, ${who}: the switch lower down also answers the question at the top`, async ({ browser, baseURL, problems }) => {
    const { page, close } = await on(browser, baseURL, problems, who, "icon");
    await page.goto(at);
    await expect(question(page)).toBeVisible();
    await theSwitch(page).click();
    await expect(page.getByText("Έτοιμο!")).toBeVisible();
    await expect(question(page)).toHaveCount(0);
    await page.reload();
    await expect(theSwitch(page)).toBeChecked();
    await expect(question(page)).toHaveCount(0);
    await close();
  });

for (const { who, setting } of [{ who: "customer", setting: "/my-bookings" }, { who: "pro2", setting: "/dashboard?tab=bookings" }] as const)
  test(`Ψ3 iPhone, ${who}: on in the icon, so Safari says so instead of asking`, async ({ browser, baseURL, problems }) => {
    const booking = await makeBooking("customer", "pro2");
    await saveDevice(who, "https://web.push.apple.com/copy-icon");
    const { page, close } = await on(browser, baseURL, problems, who, "iPhone");
    await page.goto(who === "customer" ? `/bookings/${booking.id}` : "/dashboard");
    await expect(page.getByText(ON_ELSEWHERE)).toBeVisible();
    await expect(question(page)).toHaveCount(0);
    await page.getByText(ON_ELSEWHERE).scrollIntoViewIfNeeded();
    await picture(page, `iphone-${who}`);
    await page.goto(setting);
    await expect(page.locator("#phone-notifications")).toContainText(ON_ELSEWHERE);
    await close();
  });

test("Ψ4 only one's own devices count, and a visitor cannot ask", async ({ browser, baseURL, problems }) => {
  const booking = await makeBooking("customer", "pro2");
  await saveDevice("customer2", "https://web.push.apple.com/copy-somebody-else");
  const { page, close } = await on(browser, baseURL, problems, "customer");
  await page.goto(`/bookings/${booking.id}`);
  await expect(question(page)).toBeVisible();
  await close();
  const { visitor } = await import("./lib");
  expect((await visitor().rpc("push_on_elsewhere", { p_endpoint: null })).error?.code).toBe("42501");
});

test("Ψ5 on a second device it can be switched on there too", async ({ browser, baseURL, problems }) => {
  const booking = await makeBooking("customer", "pro2");
  await saveDevice("customer", "https://fcm.googleapis.com/fcm/send/copy-phone");
  const { page, close } = await on(browser, baseURL, problems, "customer");
  await page.goto(`/bookings/${booking.id}`);
  await expect(page.getByText(ON_ELSEWHERE)).toBeVisible();
  await page.getByRole("button", { name: "Άνοιξέ τες και εδώ" }).click();
  await expect(page.getByText("Έτοιμο!")).toBeVisible();
  expect(await must(root.from("push_devices").select("id").eq("user_id", (await dbAs("customer")).uid))).toHaveLength(2);
  await close();
});
