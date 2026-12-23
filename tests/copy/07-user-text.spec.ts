// Whatever people type is shown as text and never runs as a program
import { test, expect, pro, root, must, cleanSlate, customerId, makeBooking, type Person } from "./lib";

const EVIL = `</script><img src=x onerror="window.__ran=1"><script>window.__ran=1</script>`;

test("Χ14 a program hidden in a text does not run for anybody", async ({ page, as }) => {
  test.setTimeout(150_000);
  await cleanSlate();
  const p = await pro("pro2");
  const old = await must(root.from("professionals").select("bio, last_name, city, price_text").eq("id", p.id).single());
  try {
    await must(root.from("professionals").update({ bio: EVIL, last_name: EVIL.slice(0, 95), city: EVIL.slice(0, 95), price_text: EVIL.slice(0, 95) }).eq("id", p.id).select("id"));
    await makeBooking("customer", "pro2", { description: EVIL, customer_name: EVIL });
    await must(root.from("reviews").insert({ customer_id: await customerId("customer"), professional_id: p.id, rating: 4, type: "user", text: EVIL }).select("id"));
    await must(root.from("contact_messages").insert({ name: EVIL.slice(0, 95), email: "x@trustia.test", subject: EVIL.slice(0, 95), message: EVIL }).select("id"));
    const { slug } = await must(root.from("professionals").select("slug").eq("id", p.id).single());
    const open: [Person | null, string[]][] = [
      [null, [`/professional/${slug}`, "/services", "/", "/electrician/kentro"]],
      ["customer", [`/professional/${slug}`, "/my-bookings"]],
      ["pro2", ["overview", "bookings", "reviews", "profile"].map((t) => `/dashboard?tab=${t}`)],
      ["admin", ["overview", "professionals", "reports", "categories"].map((t) => `/admin?tab=${t}`)],
    ];
    for (const [who, paths] of open) {
      const w = who ? await as(who) : page;
      for (const path of paths) {
        await w.goto(path);
        await w.waitForTimeout(400);
        expect(await w.evaluate(() => (window as unknown as { __ran?: number }).__ran), `${who ?? "visitor"} ${path}`).toBeUndefined();
      }
    }
  } finally {
    await must(root.from("professionals").update(old).eq("id", p.id).select("id"));
    await cleanSlate();
  }
});
