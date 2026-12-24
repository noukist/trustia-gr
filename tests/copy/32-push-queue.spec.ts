// Phone notifications wait only for people with a device, and a late one is
// fetched by the clock (migration 118). On live a test once stayed behind 60
// notifications of people who had never switched them on.
import { execFileSync } from "node:child_process";
import { test, expect, root, must, cleanSlate, dbAs, makeBooking, type Person } from "./lib";

/** The clock's function is private: only from inside the database of the copy */
const sql = (text: string) => execFileSync("docker", ["exec", "-i", "supabase_db_trustia-copy", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qtA"], { input: text, encoding: "utf8" }).trim();
const knock = () => sql("SELECT private.knock_for_pushes()");

const addDevice = async (who: Person) => must((await dbAs(who)).rpc("save_push_device", {
  p_endpoint: `https://web.push.apple.com/copy-${who}`, p_p256dh: "A".repeat(87), p_auth: "b".repeat(22),
}).then((r) => ({ data: true, error: r.error })));
const note = async (who: Person, extra: Record<string, unknown> = {}) => must(root.from("notifications").insert({
  user_id: (await dbAs(who)).uid, title: "Δοκιμή", body: "Δοκιμή", channel: "inbox", email_status: "skipped", ...extra,
}).select("id, push_status").single());
const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();

const empty = async () => {
  await must(root.from("push_devices").delete().not("id", "is", null).select("id"));
  await must(root.from("notifications").update({ push_status: "skipped" }).eq("push_status", "pending").select("id"));
};
test.beforeEach(async () => { await cleanSlate(); await empty(); });
test.afterAll(empty);

test("Φ1 a request waits for the phone only if the professional has a device", async () => {
  const uid = (await dbAs("pro")).uid;
  const statusOf = async (booking: string) => (await must(root.from("notifications").select("push_status").eq("booking_id", booking).eq("user_id", uid))).map((n) => n.push_status);
  const before = await makeBooking("customer", "pro");
  expect(await statusOf(before.id)).toEqual(["skipped"]);
  await addDevice("pro");
  const after = await makeBooking("customer2", "pro");
  expect(await statusOf(after.id)).toEqual(["pending"]);
});

test("Φ2 the test button is first in line behind 200 notifications of people without a device", async () => {
  const uid = (await dbAs("customer2")).uid;
  await must(root.from("notifications").insert(Array.from({ length: 200 }, () => ({
    user_id: uid, title: "Δοκιμή", body: "Δοκιμή", channel: "inbox", email_status: "skipped", created_at: ago(600),
  }))).select("id"));
  await addDevice("customer");
  await must((await dbAs("customer")).rpc("send_test_push").then((r) => ({ data: true, error: r.error })));
  const waiting = await must(root.from("notifications").select("kind").eq("push_status", "pending"));
  expect(waiting).toEqual([{ kind: "push_test" }]);
});

test("Φ3 the clock comes back for a late one, not for a new or an old one", async () => {
  await addDevice("customer");
  expect(knock()).toBe("f");
  await note("customer");                                    // its own page is sending it now
  expect(knock()).toBe("f");
  await note("customer", { created_at: ago(25 * 3600) });    // no longer news
  expect(knock()).toBe("f");
  await note("customer", { created_at: ago(60) });
  expect(knock()).toBe("t");
  expect(sql("SELECT schedule FROM cron.job WHERE jobname = 'waiting-pushes' AND active")).toBe("* * * * *");
});

test("Φ4 nobody signed in can start the clock or see who has a device", async () => {
  const me = await dbAs("customer");
  expect((await me.rpc("knock_for_pushes")).error).not.toBeNull();
  expect((await me.from("push_devices").select("id")).error).not.toBeNull();
});
