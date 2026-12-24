// The address that the alarm looks at (app/api/health)
import { test, expect } from "./lib";

test("Ε40 the health address says that all is well, and nothing more", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ site: "ok", database: "ok" });
  expect(res.headers()["cache-control"]).toContain("no-store");
});
