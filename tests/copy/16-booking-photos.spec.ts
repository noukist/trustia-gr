// A photo of the problem in a booking (migration 075): who sees it, what
// leaves the phone, how many fit, and when it goes away.
import type { Page } from "@playwright/test";
import { test, expect, root, must, cleanSlate, dbAs, visitor, makeBooking, customerId, pro, day, SENT, type Person } from "./lib";

const files = () => root.storage.from("booking-photos");
const inBooking = async (id: string) => (await must(files().list(id))).map((f) => f.name).sort();
const bucketOf = async (who: Person) => (await dbAs(who)).storage.from("booking-photos");

test.beforeEach(async () => {
  for (const folder of await must(files().list())) {
    const names = await inBooking(folder.name);
    await must(files().remove(names.map((n) => `${folder.name}/${n}`)));
  }
  await cleanSlate();
});

/** A photo as a phone makes it: large, and with the place written inside */
async function phonePhoto(page: Page, name = "boiler.jpg", color = "#8a5") {
  const base64 = await page.evaluate((fill) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 2400, height: 1800 });
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = fill; ctx.fillRect(0, 0, 2400, 1800);
    ctx.fillStyle = "#fff"; ctx.fillRect(300, 300, 900, 600);
    return canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
  }, color);
  const jpeg = Buffer.from(base64, "base64");
  const inside = Buffer.from("Exif\0\0SECRET-PLACE 37.9838,23.7275");
  const head = Buffer.from([0xff, 0xe1, 0, inside.length + 2]);
  return { name, mimeType: "image/jpeg", buffer: Buffer.concat([jpeg.subarray(0, 2), head, inside, jpeg.subarray(2)]) };
}
const tiny = () => new Blob([Buffer.from([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" });

test("Π40 the customer sends a photo with the request, and the professional sees it, small and without the place", async ({ as }) => {
  const page = await as("customer");
  await page.goto(`/professional/${(await pro("pro2")).slug}`);
  await page.getByRole("button", { name: "Επιλογή ημερομηνίας" }).first().click();
  await page.locator("#booking-date").fill(day(4));
  const photo = await phonePhoto(page);
  expect(photo.buffer.includes("SECRET-PLACE")).toBe(true);
  await page.getByTestId("photo-input").setInputFiles([photo, await phonePhoto(page, "pipe.jpg", "#58a")]);
  await expect(page.getByRole("img", { name: /^Φωτογραφία/ })).toHaveCount(2);
  await page.getByRole("button", { name: "Αφαίρεσε: Φωτογραφία 2" }).click();
  await page.locator("form button[type=submit]").click();
  await expect(page.getByText(SENT)).toBeVisible();

  const { id } = await must(root.from("bookings").select("id").single());
  expect(await inBooking(id)).toEqual(["1.jpg"]);
  const saved = Buffer.from(await (await must(files().download(`${id}/1.jpg`))).arrayBuffer());
  expect(saved.includes("SECRET-PLACE")).toBe(false);
  expect(saved.includes("Exif")).toBe(false);

  const boss = await as("pro2");
  await boss.goto(`/bookings/${id}`);
  const seen = boss.getByRole("img", { name: "Φωτογραφία 1" });
  await expect.poll(() => seen.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([1600, 1200]);
  await expect(boss.getByRole("button", { name: /Αφαίρεσε|Πρόσθεσε φωτογραφία/ })).toHaveCount(0);
  await boss.getByRole("button", { name: "Άνοιξε: Φωτογραφία 1" }).click();
  await expect(boss.getByRole("dialog", { name: "Φωτογραφία 1" })).toBeVisible();
  await boss.keyboard.press("Escape");
  await expect(boss.getByRole("dialog", { name: "Φωτογραφία 1" })).toBeHidden();
});

test("Π41 the customer adds and removes photos on the page of the booking; three fit", async ({ as }) => {
  const b = await makeBooking("customer", "pro2");
  const page = await as("customer");
  await page.goto(`/bookings/${b.id}`);
  const four = [];
  for (const name of ["a", "b", "c", "d"]) four.push(await phonePhoto(page, `${name}.jpg`));
  await expect(page.getByRole("button", { name: "Πρόσθεσε φωτογραφία" })).toBeVisible();
  await page.getByTestId("photo-input").setInputFiles(four);
  await expect(page.getByText("Χωράνε έως 3 φωτογραφίες")).toBeVisible();
  await expect(page.getByRole("img", { name: /^Φωτογραφία/ })).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Πρόσθεσε φωτογραφία" })).toHaveCount(0);
  await page.getByRole("button", { name: "Αφαίρεσε: Φωτογραφία 2" }).click();
  await expect(page.getByText("Η φωτογραφία σβήστηκε.")).toBeVisible();
  expect(await inBooking(b.id)).toEqual(["1.jpg", "3.jpg"]);
  // The place that became free is used again
  await page.getByTestId("photo-input").setInputFiles(four[0]);
  await expect(page.getByText("Προστέθηκε.")).toBeVisible();
  expect(await inBooking(b.id)).toEqual(["1.jpg", "2.jpg", "3.jpg"]);
  // A file that only pretends to be a photo
  await page.getByRole("button", { name: "Αφαίρεσε: Φωτογραφία 1" }).click();
  await page.getByTestId("photo-input").setInputFiles({ name: "x.jpg", mimeType: "image/jpeg", buffer: Buffer.from("<script>alert(1)</script>") });
  await expect(page.getByText("Κάποιο αρχείο δεν ανοίγει ως φωτογραφία")).toBeVisible();
});

test("Π42 the request goes even when the photo does not", async ({ as }) => {
  const page = await as("customer");
  await page.route("**/storage/v1/object/booking-photos/**", (r) => r.abort());
  await page.goto(`/professional/${(await pro("pro2")).slug}`);
  await page.getByRole("button", { name: "Επιλογή ημερομηνίας" }).first().click();
  await page.locator("#booking-date").fill(day(4));
  await page.getByTestId("photo-input").setInputFiles(await phonePhoto(page));
  await expect(page.getByRole("img", { name: /^Φωτογραφία/ })).toHaveCount(1);
  await page.locator("form button[type=submit]").click();
  await expect(page.getByText(SENT)).toBeVisible();
  await expect(page.getByText("κάποια φωτογραφία δεν ανέβηκε")).toBeVisible();
  expect(await must(root.from("bookings").select("id"))).toHaveLength(1);
});

test("Χ50 nobody else can see, add, replace or delete a photo", async () => {
  const b = await makeBooking("customer", "pro2");
  const path = `${b.id}/1.jpg`;
  expect((await (await bucketOf("customer")).upload(path, tiny())).error).toBeNull();

  for (const stranger of ["customer2", "pro", "newcomer"] as Person[]) {
    const his = await bucketOf(stranger);
    expect((await his.list(b.id)).data, stranger).toEqual([]);
    expect((await his.download(path)).error, stranger).not.toBeNull();
    expect((await his.createSignedUrl(path, 60)).error, stranger).not.toBeNull();
    expect((await his.upload(`${b.id}/2.jpg`, tiny())).error, stranger).not.toBeNull();
    expect((await his.remove([path])).data ?? [], stranger).toEqual([]);
  }
  const nobody = visitor().storage.from("booking-photos");
  expect((await nobody.download(path)).error).not.toBeNull();
  expect((await nobody.upload(`${b.id}/2.jpg`, tiny())).error).not.toBeNull();
  // The bucket is private: the public address opens nothing
  expect((await fetch(nobody.getPublicUrl(path).data.publicUrl)).ok).toBe(false);

  // The professional looks, and nothing more
  const boss = await bucketOf("pro2");
  expect((await boss.download(path)).error).toBeNull();
  expect((await boss.upload(`${b.id}/2.jpg`, tiny())).error).not.toBeNull();
  expect((await boss.upload(path, tiny(), { upsert: true })).error).not.toBeNull();
  expect((await boss.remove([path])).data ?? []).toEqual([]);
  expect((await boss.move(path, `${b.id}/3.jpg`)).error).not.toBeNull();
  expect(await inBooking(b.id)).toEqual(["1.jpg"]);
  expect((await (await bucketOf("admin")).download(path)).error).toBeNull();

  // Banned: the photos of open requests close too
  const id = (await pro("pro2")).id;
  await must(root.from("professionals").update({ status: "banned" }).eq("id", id).select("id"));
  try {
    expect((await boss.download(path)).error).not.toBeNull();
  } finally {
    await must(root.from("professionals").update({ status: "active" }).eq("id", id).select("id"));
  }
});

test("Χ51 only three places, only JPEG, only while the appointment is ahead", async () => {
  const mine = await bucketOf("customer");
  const b = await makeBooking("customer", "pro2");
  for (const name of ["0.jpg", "4.jpg", "1.png", "1.jpg.html", "a/1.jpg", "../1.jpg", "1.JPG"])
    expect((await mine.upload(`${b.id}/${name}`, tiny())).error, name).not.toBeNull();
  expect((await mine.upload("1.jpg", tiny())).error).not.toBeNull();
  expect((await mine.upload(`${b.id}/1.jpg`, new Blob(["<svg/>"], { type: "image/svg+xml" }), { contentType: "image/svg+xml" })).error).not.toBeNull();
  expect((await mine.upload(`${b.id}/1.jpg`, new Blob([Buffer.alloc(3_200_000)], { type: "image/jpeg" }))).error).not.toBeNull();
  // Ten at once for the same place: one gets it
  const race = await Promise.all(Array.from({ length: 10 }, () => mine.upload(`${b.id}/1.jpg`, tiny())));
  expect(race.filter((r) => !r.error)).toHaveLength(1);
  expect((await mine.upload(`${b.id}/1.jpg`, tiny(), { upsert: true })).error).not.toBeNull();

  const past = await makeBooking("customer", "pro2", { status: "completed", booking_date: day(-1) });
  expect((await mine.upload(`${past.id}/1.jpg`, tiny())).error).not.toBeNull();
});

test("Χ52 after a no the professional no longer sees it, and the photo goes along to the next one", async () => {
  const mine = await bucketOf("customer"), boss = await bucketOf("pro2");
  const b = await makeBooking("customer", "pro2");
  await must(mine.upload(`${b.id}/1.jpg`, tiny()));
  await must(root.from("bookings").update({ status: "declined" }).eq("id", b.id).select("id"));
  expect((await boss.download(`${b.id}/1.jpg`)).error).not.toBeNull();
  // The copy that the site makes for the same request to someone else (app/actions/booking.ts)
  const next = await makeBooking("customer", "pro");
  expect((await mine.copy(`${b.id}/1.jpg`, `${next.id}/1.jpg`)).error).toBeNull();
  expect((await (await bucketOf("pro")).download(`${next.id}/1.jpg`)).error).toBeNull();
  // Not into the booking of somebody else
  const foreign = await makeBooking("customer2", "pro");
  expect((await mine.copy(`${b.id}/1.jpg`, `${foreign.id}/1.jpg`)).error).not.toBeNull();
});

test("Χ53 30 days after the job, 3 days after a no, the photo is due, not before, and only the server may ask", async () => {
  const mine = await bucketOf("customer");
  const put = async (extra: Record<string, unknown>) => {
    const b = await makeBooking("customer", "pro2");
    await must(mine.upload(`${b.id}/1.jpg`, tiny()));
    await must(root.from("bookings").update(extra).eq("id", b.id).select("id"));
    return `${b.id}/1.jpg`;
  };
  const old    = await put({ status: "completed", booking_date: day(-31) });
  const recent = await put({ status: "completed", booking_date: day(-29) });
  const justNo = await put({ status: "declined" });
  // Its day was 4 days ago; the closing counts from the earlier of the two
  const oldNo  = await put({ status: "expired", booking_date: day(-4) });
  const gone   = await put({});
  await must(root.from("bookings").delete().eq("id", gone.slice(0, 36)).select("id"));

  expect((await must(root.rpc("booking_photos_due"))).sort()).toEqual([old, gone, oldNo].sort());
  const boss = await bucketOf("pro2");
  expect((await boss.download(old)).error).not.toBeNull();
  expect((await boss.download(recent)).error).toBeNull();
  for (const who of ["customer", "pro2", "admin"] as Person[])
    expect((await (await dbAs(who)).rpc("booking_photos_due")).error, who).not.toBeNull();
  expect((await visitor().rpc("run_photo_cleanup")).error).not.toBeNull();

  // The customer deletes their account: at once, for the professional too
  const me = await customerId("customer");
  try {
    await must(root.from("customers").update({ deleted_at: new Date().toISOString() }).eq("id", me).select("id"));
    expect((await must(root.rpc("booking_photos_due"))).sort()).toEqual([old, gone, oldNo, recent, justNo].sort());
    expect((await boss.download(recent)).error).not.toBeNull();
  } finally {
    await must(root.from("customers").update({ deleted_at: null }).eq("id", me).select("id"));
  }
  expect(await inBooking(justNo.slice(0, 36))).toEqual(["1.jpg"]);
});
