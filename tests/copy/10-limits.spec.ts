// =============================================================
// tests/copy/10-limits.spec.ts: limits on what one account can write
// =============================================================
// Migration 050 and the public addresses under /api. Every limit is
// tried straight on the database, the way a program would do it.
// =============================================================
import { API, PASSWORD, cleanSlate, customerId, day, dbAs, expect, hasMigration, must, pro, root, test, visitor } from "./lib";

test.skip(!hasMigration("050"), "needs migration 050");
test.beforeEach(cleanSlate);

const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const FOREIGN = "https://pictures.example/a.png";
/** Runs it n times, one after the other, and counts what was accepted */
async function accepted(n: number, run: (i: number) => PromiseLike<{ error: unknown }>) {
  let ok = 0;
  for (let i = 0; i < n; i++) if (!(await run(i)).error) ok++;
  return ok;
}

test("Λ1 three open requests to the same professional, also when sent together", async () => {
  const c = await dbAs("customer");
  const row = { customer_id: await customerId("customer"), professional_id: (await pro("pro2")).id, booking_mode: "date", booking_date: day(4), customer_name: "Μαρία" };
  const answers = await Promise.all(Array.from({ length: 10 }, () => c.from("bookings").insert(row)));
  expect(answers.filter((a) => !a.error)).toHaveLength(3);
  expect(answers.find((a) => a.error)?.error?.message).toBe("too_many_open");
  // Cancelling makes room, up to five in a day
  await must(root.from("bookings").update({ status: "cancelled" }).eq("customer_id", row.customer_id).select("id"));
  expect(await accepted(5, () => c.from("bookings").insert(row))).toBe(2);
});

test("Λ2 a name never becomes a link in an email", async () => {
  const c = await dbAs("customer");
  const send = async (name: string) => (await must(c.from("bookings").insert({
    customer_id: await customerId("customer"), professional_id: (await pro("pro2")).id, booking_mode: "date", booking_date: day(4), customer_name: name,
  }).select("customer_name").single())).customer_name;
  expect(await send("Δες https://shop.example/pay")).toBe("Δες https shop. example pay");
  expect(await send("Γ.Παπαδόπουλος")).toBe("Γ. Παπαδόπουλος");
  const titles = await must(root.from("notifications").select("title").eq("user_id", (await dbAs("pro2")).uid));
  expect(titles.length).toBe(2);
  for (const { title } of titles) expect(title).not.toMatch(/\/\/|\w\.\w/);
});

test("Λ3 writing and deleting a review again and again does not work", async () => {
  // A customer of its own: the wait lasts a month, longer than one run on a kept copy
  const email = `reviewer-${Date.now()}@example.com`;
  const { data } = await root.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  const c = visitor();
  expect((await c.auth.signInWithPassword({ email, password: PASSWORD })).error).toBeNull();
  const { id } = await must(root.from("customers").select("id").eq("user_id", data.user!.id).single());
  const row = { customer_id: id, professional_id: (await pro("pro2")).id, rating: 4, text: "ok" };
  await must(root.from("person_events").insert({ user_id: data.user!.id, type: "phone_revealed", professional_id: row.professional_id }).select("id")); // a review needs a contact first
  const n = await accepted(6, async () => {
    const r = await c.from("reviews").insert(row);
    await c.from("reviews").delete().eq("customer_id", row.customer_id);
    return r;
  });
  expect(n).toBe(1); // the next one waits (migration 140)
  await root.auth.admin.deleteUser(data.user!.id);
});

test("Λ4 one open report for each profile", async () => {
  const c = await dbAs("customer");
  const row = { reporter_id: c.uid, target_type: "professional", target_id: (await pro("pro")).id, reason: "other", status: "pending" };
  expect(await accepted(4, () => c.from("reports").insert(row))).toBe(1);
  expect((await c.from("reports").insert(row)).error?.message).toBe("already_reported");
  // Ten a day, whatever date the program writes on them
  await cleanSlate();
  const many = await accepted(13, () => c.from("reports").insert({ ...row, target_id: crypto.randomUUID(), created_at: "2020-01-01" }));
  expect(many).toBe(10);
});

test("Λ5 'notify me' only for a category that exists, ten a day for one address", async () => {
  const email = `limit-${Date.now()}@example.com`;
  const ask = (category_id: string, location: string) => visitor().from("notification_requests").insert({ email, category_id, location });
  const refusal = (await ask("no-such-thing", "Αθήνα")).error;
  // Migration 071 closes the table to visitors: its own stories (12-notify-me) cover the new way in
  test.skip(refusal?.code === "42501", "the table is closed: 071 is here");
  expect(refusal?.message).toBe("unknown_category");
  expect(await accepted(12, (i) => ask("plumber", `Πόλη ${i}`))).toBe(10);
  await must(root.from("notification_requests").delete().eq("email", email).select("id"));
});

test("Λ6 pictures only from one's own folder here", async () => {
  const [p, other] = [await dbAs("pro"), await dbAs("pro2")];
  const me = await pro("pro");
  const own = (uid: string) => `${API}/storage/v1/object/public/avatars/${uid}/profile.jpg?t=1`;
  const set = (avatar_url: string) => p.from("professionals").update({ avatar_url }).eq("id", me.id);
  for (const url of [FOREIGN, own(other.uid), own(p.uid) + ")", `https://evil.example/?${own(p.uid)}`])
    expect((await set(url)).error?.message, url).toBe("foreign_picture");
  expect((await set(own(p.uid))).error).toBeNull();
  await must(root.from("professionals").update({ avatar_url: null }).eq("id", me.id).select("id"));
  expect((await p.from("portfolio_photos").insert({ professional_id: me.id, photo_url: FOREIGN })).error?.message).toBe("foreign_picture");

  const c = await dbAs("customer");
  await must(c.from("customers").update({ avatar_url: FOREIGN }).eq("user_id", c.uid).select("id"));
  expect((await must(root.from("customers").select("avatar_url").eq("user_id", c.uid).single())).avatar_url).toBeNull();
});

test("Λ7 a new account brings a picture from Google, not from anywhere, and a plain name", async () => {
  for (const [picture, kept] of [["https://lh3.googleusercontent.com/a/abc=s96-c", true], [FOREIGN, false]] as const) {
    const { data, error } = await root.auth.admin.createUser({
      email: `new-${Date.now()}@example.com`, password: PASSWORD, email_confirm: true,
      user_metadata: { full_name: "Win www.shop.example/x", avatar_url: picture },
    });
    expect(error).toBeNull();
    const row = await must(root.from("customers").select("avatar_url, display_name").eq("user_id", data.user!.id).single());
    expect(row.avatar_url).toBe(kept ? picture : null);
    expect(row.display_name).toBe("Win www. shop. example x");
    await root.auth.admin.deleteUser(data.user!.id);
  }
  // An address is not a name, so nobody reads its pieces under a review
  const c = await dbAs("customer"), id = await customerId("customer");
  const { display_name: before } = await must(root.from("customers").select("display_name").eq("id", id).single());
  for (const address of ["maria@example.com", "www.shop.example"]) {
    const row = await must(c.from("customers").update({ display_name: address }).eq("id", id).select("display_name").single());
    expect(row.display_name, address).toBeNull();
  }
  await must(root.from("customers").update({ display_name: before }).eq("id", id).select("id"));
});

test("Λ8 the list of files is only for their owner, and has an end", async () => {
  const [c, p] = [await dbAs("customer"), await dbAs("pro2")];
  const put = (path: string) => p.storage.from("portfolio").upload(path, PIXEL, { contentType: "image/png", upsert: true });
  expect((await put(`${p.uid}/a.png`)).error).toBeNull();
  expect((await put(`${p.uid}/a.png`)).error, "the same file again").toBeNull();
  expect((await p.storage.from("portfolio").list(p.uid)).data?.length).toBeGreaterThan(0);
  expect((await c.storage.from("portfolio").list(p.uid)).data).toHaveLength(0);
  expect((await c.storage.from("portfolio").list("")).data).toHaveLength(0);
  // The picture itself stays public
  expect((await fetch(p.storage.from("portfolio").getPublicUrl(`${p.uid}/a.png`).data.publicUrl)).status).toBe(200);

  let ok = 0;
  for (let i = 0; i < 160; i += 10) // ten at a time, or it takes long
    ok += (await Promise.all(Array.from({ length: 10 }, (_, j) => put(`${p.uid}/q${i + j}.png`)))).filter((r) => !r.error).length;
  expect(ok).toBeGreaterThan(100);
  expect(ok).toBeLessThan(160);
  const { data: files } = await p.storage.from("portfolio").list(p.uid, { limit: 1000 });
  await must(p.storage.from("portfolio").remove(files!.map((f) => `${p.uid}/${f.name}`)));
});

test("Λ9 what belongs to a closed profile closes with it", async () => {
  const me = await pro("pro");
  const services = () => must(visitor().from("professional_services").select("id").eq("professional_id", me.id));
  expect((await services()).length).toBeGreaterThan(0);
  await must(root.from("professionals").update({ status: "banned" }).eq("id", me.id).select("id"));
  try {
    expect(await services()).toHaveLength(0);
  } finally {
    await must(root.from("professionals").update({ status: "active" }).eq("id", me.id).select("id"));
  }
});

test("Λ10 internal columns are not readable", async () => {
  for (const [table, column] of [["reviews", "removed_reason"], ["reviews", "hidden_reason"], ["reviews", "removed_by"], ["professionals", "billing_plan"], ["professionals", "profile_views"]])
    expect((await visitor().from(table).select(column).limit(1)).error?.code, `${table}.${column}`).toBe("42501");
});

test("Λ11 the public addresses answer only what the site asks", async ({ request }) => {
  expect((await request.get("/api/places?placeId=../../x")).status()).toBe(400);
  expect((await request.get(`/api/places?input=${"a".repeat(200)}`)).status()).toBe(400);
  // The picture for links does not take words from the address
  const plain = await (await request.get("/api/og")).body();
  expect((await (await request.get("/api/og?title=Hello&sub=World")).body()).equals(plain)).toBe(true);
});
