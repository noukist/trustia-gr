// The browser says "on", but its address is dead (migration 119). On the
// first real Android the site saved the dead address again and again, and
// nobody was told. A browser without a window has no push service, so a
// pretend one stands in for it here; the database and the page are real.
import { type BrowserContext } from "@playwright/test";
import { test, expect, root, must, cleanSlate, dbAs, signIn, watch, PEOPLE } from "./lib";

const TITLE = "Ειδοποιήσεις σε αυτή τη συσκευή";

/** Remembers its address like a browser does, and gives a new one after "unsubscribe" */
const pretend = (context: BrowserContext) => context.addInitScript(() => {
  const at = "test_push_address", allowed = "test_push_permission";
  if (!localStorage.getItem(allowed)) localStorage.setItem(allowed, "granted");
  Object.defineProperty(Notification, "permission", { get: () => localStorage.getItem(allowed) });
  Notification.requestPermission = async () => { localStorage.setItem(allowed, "granted"); return "granted"; };
  const now = () => {
    const n = localStorage.getItem(at);
    return n && {
      endpoint: `https://fcm.googleapis.com/fcm/send/copy-${n}`,
      toJSON: () => ({ endpoint: `https://fcm.googleapis.com/fcm/send/copy-${n}`, keys: { p256dh: "A".repeat(87), auth: "b".repeat(22) } }),
      unsubscribe: async () => { localStorage.removeItem(at); return true; },
    };
  };
  PushManager.prototype.getSubscription = async () => now() as never;
  PushManager.prototype.subscribe = async () => {
    if (!localStorage.getItem(at)) localStorage.setItem(at, crypto.randomUUID());
    return now() as never;
  };
});

const uid = async () => (await dbAs("customer")).uid;
const devices = async () => must(root.from("push_devices").select("id, endpoint").eq("user_id", await uid()));
const addresses = async () => (await devices()).map((d) => d.endpoint.split("copy-")[1]);
/** What the sender does when Google answers 404 or 410 */
const dies = async () => { for (const d of await devices()) await must(root.rpc("push_device_gone", { p_id: d.id }).then((r) => ({ data: true, error: r.error }))); };
/** The sender, which the copy does not have: gives the waiting test this end */
async function deliver(end: "sent" | "dead") {
  await expect.poll(async () => (await must(root.from("notifications").select("id").eq("user_id", await uid()).eq("kind", "push_test").eq("push_status", "pending"))).length, { timeout: 15_000 }).toBe(1);
  if (end === "dead") await dies();
  await must(root.from("notifications").update({ push_status: end === "dead" ? "skipped" : "sent" }).eq("user_id", await uid()).eq("kind", "push_test").select("id"));
}

let context: BrowserContext;
const clean = async () => {
  await must(root.from("push_devices").delete().not("id", "is", null).select("id"));
  await must(root.from("notifications").delete().eq("kind", "push_test").select("id"));
};
test.beforeEach(async ({ browser, baseURL }) => {
  await cleanSlate(); await clean();
  await must(root.from("push_keys").upsert({ one: true, public_key: "B".repeat(87), private_key: "copy" }, { onConflict: "one", ignoreDuplicates: true }).select("one"));
  context = await browser.newContext({ baseURL, locale: "el-GR", timezoneId: "Europe/Athens" });
  await pretend(context);
});
test.afterEach(async () => { await context.close(); await clean(); });

async function open(problems: string[]) {
  const page = await context.newPage();
  watch(page, problems);
  await signIn(page, PEOPLE.customer.email);
  await page.waitForURL((u) => !u.pathname.includes("login"));
  await page.goto("/my-bookings");
  const box = page.locator("#phone-notifications");
  await expect(box.getByRole("switch", { name: TITLE })).toBeVisible();
  return { page, box, onOff: box.getByRole("switch", { name: TITLE }) };
}
const newVisit = (page: import("@playwright/test").Page) => page.evaluate(() => sessionStorage.removeItem("trustia_push_checked"));

test("Χ1 a dead address is replaced quietly at the next visit", async ({ problems }) => {
  const { page, onOff } = await open(problems);
  await onOff.click();
  await expect(page.getByText("Έτοιμο!")).toBeVisible();
  const [first] = await addresses();
  await dies();
  expect(await addresses()).toEqual([]);

  await newVisit(page);
  await page.reload();
  await expect.poll(addresses).toHaveLength(1);
  expect((await addresses())[0]).not.toBe(first);
  await expect(onOff).toBeChecked();
});

test("Χ2 the test finds the dead address, renews it, sends again and says so", async ({ problems }) => {
  const { page, box, onOff } = await open(problems);
  await onOff.click();
  await expect(page.getByText("Έτοιμο!")).toBeVisible();
  await box.getByRole("button", { name: "Στείλε μου μία δοκιμαστική" }).click();
  await deliver("dead");
  await deliver("sent");
  await expect(box.getByText("Την ανανεώσαμε και στάλθηκε")).toBeVisible({ timeout: 15_000 });
  expect(await addresses()).toHaveLength(1);
});

test("Χ3 when a new address does not help either, the person is told", async ({ problems }) => {
  const { page, box, onOff } = await open(problems);
  await onOff.click();
  await expect(page.getByText("Έτοιμο!")).toBeVisible();
  await box.getByRole("button", { name: "Στείλε μου μία δοκιμαστική" }).click();
  await deliver("dead");
  await deliver("dead");
  await expect(box.getByRole("alert")).toContainText("δεν φτάνουν σε αυτή τη συσκευή", { timeout: 15_000 });
});

test("Χ4 the phone took the permission back: no silence, and one press repairs it", async ({ problems }) => {
  const { page, box, onOff } = await open(problems);
  await onOff.click();
  await expect(page.getByText("Έτοιμο!")).toBeVisible();
  await page.evaluate(() => { localStorage.setItem("test_push_permission", "default"); localStorage.removeItem("test_push_address"); });
  await page.reload();
  await expect(box).toContainText("Σταμάτησαν σε αυτή τη συσκευή χωρίς να τις κλείσεις εσύ");
  await expect(onOff).not.toBeChecked();
  await onOff.click();
  await expect(page.getByText("Έτοιμο!")).toBeVisible();
  await expect(box).not.toContainText("Σταμάτησαν");
});

test("Χ5 whoever switches them off stays off, and hears nothing about it", async ({ problems }) => {
  const { page, box, onOff } = await open(problems);
  await onOff.click();
  await expect(page.getByText("Έτοιμο!")).toBeVisible();
  await onOff.click();
  await expect(page.getByText("Έκλεισαν σε αυτή τη συσκευή.")).toBeVisible();
  await newVisit(page);
  await page.reload();
  await expect(onOff).not.toBeChecked();
  await expect(box).not.toContainText("Σταμάτησαν");
  expect(await addresses()).toEqual([]);
});

test("Χ6 no connection to the database for a moment: a working address is kept", async ({ problems }) => {
  const { page, onOff } = await open(problems);
  await onOff.click();
  await expect(page.getByText("Έτοιμο!")).toBeVisible();
  const before = await addresses();
  await newVisit(page);
  await page.route("**/rpc/save_push_device", (r) => r.abort());
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await page.waitForTimeout(1500);
  await expect(onOff).toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem("test_push_address"))).toBe(before[0]);
  expect(await addresses()).toEqual(before);
  problems.length = 0; // the refused call is meant
});

test("Χ7 nobody signed in can declare a device dead or read the dead ones", async () => {
  const me = await dbAs("customer");
  expect((await me.rpc("push_device_gone", { p_id: crypto.randomUUID() })).error?.code).toBe("42501");
  expect((await me.from("dead_push_addresses").select("*")).error).not.toBeNull();
});
