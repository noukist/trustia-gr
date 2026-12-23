// Staff groups: a person of the team can do what the group allows, and nothing more
import { test, expect, pro, root, must, cleanSlate, dbAs, hasMigration, customerId, PEOPLE } from "./lib";

test.skip(!hasMigration("028"), "groups come with migration 028");
test.beforeEach(cleanSlate);

/** Puts customer2 in a group that may only look at and pause professionals of light services */
async function withLightModerator(check: (c: Awaited<ReturnType<typeof dbAs>>) => Promise<void>) {
  const admin = await dbAs("admin");
  const name = `Ελαφριές ${Date.now()}`;
  const group = await must(admin.rpc("save_staff_group", { p_id: null, p_name: name, p_description: "", p_grants: [
    { permission: "pros.view", scopeType: "tier", scopeId: "light" }, { permission: "pros.status", scopeType: "tier", scopeId: "light" }] })) as string;
  const member = await dbAs("customer2");
  try {
    expect(await must(admin.rpc("add_staff_member", { p_email: PEOPLE.customer2.email, p_role_id: group }))).toBe("added");
    await check(member);
  } finally {
    await admin.rpc("remove_staff_member", { p_user_id: member.uid, p_role_id: group });
    await admin.rpc("delete_staff_group", { p_id: group });
  }
}

test("Ο1 a moderator of light services pauses a cleaner but not a plumber", async () => {
  const cleaner = await pro("pro3"), plumber = await pro("pro");
  await withLightModerator(async (c) => {
    expect((await c.rpc("staff_set_professional_status", { p_professional_id: cleaner.id, p_status: "inactive" })).error).toBeNull();
    expect((await c.rpc("staff_set_professional_status", { p_professional_id: plumber.id, p_status: "inactive" })).error).not.toBeNull();
  });
  const rows = await must(root.from("professionals").select("id, status").in("id", [cleaner.id, plumber.id]));
  await must(root.from("professionals").update({ status: "active" }).eq("id", cleaner.id).select("id"));
  expect(Object.fromEntries(rows.map((r) => [r.id, r.status]))).toEqual({ [cleaner.id]: "inactive", [plumber.id]: "active" });
});

test("Ο2 a moderator cannot get more rights, read messages, or change settings", async () => {
  await must(root.from("contact_messages").insert({ name: "x", email: "x@trustia.test", message: "μυστικό" }).select("id"));
  const admins = await must(root.from("roles").select("id").eq("name", "admin").single());
  await withLightModerator(async (c) => {
    const refused = async (what: string, r: PromiseLike<{ data: unknown; error: unknown }>) => {
      const { data, error } = await r;
      expect(error !== null || (Array.isArray(data) && data.length === 0), what).toBe(true);
    };
    await refused("add to admins", c.rpc("add_staff_member", { p_email: PEOPLE.customer2.email, p_role_id: admins.id }));
    await refused("new group", c.rpc("save_staff_group", { p_id: null, p_name: "Δικό μου", p_description: "", p_grants: [{ permission: "settings.edit", scopeType: "all", scopeId: "" }] }));
    await refused("user_roles", c.from("user_roles").insert({ user_id: c.uid, role_id: admins.id }).select());
    await refused("role_permissions", c.from("role_permissions").update({ scope_type: "all" }).neq("permission", "x").select());
    await refused("messages", c.from("contact_messages").select("id"));
    await refused("settings", c.from("platform_settings").update({ value: 0 }).eq("key", "free_trial_months").select());
    await refused("customers", c.from("customers").select("id").neq("user_id", c.uid));
    await refused("bookings", c.from("bookings").select("id").neq("customer_id", await customerId("customer2")));
  });
});

test("Ο3 out of the group, out of the admin at once", async () => {
  await withLightModerator(async () => {});
  const c = await dbAs("customer2");
  expect((await c.rpc("staff_set_professional_status", { p_professional_id: (await pro("pro3")).id, p_status: "inactive" })).error).not.toBeNull();
});

test("Ο4 the last global admin cannot be removed", async () => {
  const admin = await dbAs("admin");
  const admins = await must(root.from("roles").select("id").eq("name", "admin").single());
  await admin.rpc("remove_staff_member", { p_user_id: admin.uid, p_role_id: admins.id });
  expect((await must(root.from("user_roles").select("user_id").eq("role_id", admins.id))).length).toBeGreaterThan(0);
});

for (const tab of ["staff", "history", "inbox"])
  test(`Ο5 admin tab opens: ${tab}`, async ({ as }) => {
    const page = await as("admin");
    expect((await page.goto(`/admin?tab=${tab}`))!.status()).toBe(200);
    await expect(page.locator("h1, h2").first()).toBeVisible();
  });
