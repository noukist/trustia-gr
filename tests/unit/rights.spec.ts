// tests/unit/rights.spec.ts
// Rights of the staff: which menus and buttons are shown (lib/access/permissions.ts).
// The database decides by itself; that is tried in tests/copy/05-forbidden and 09-staff.
import { expect, test } from "@playwright/test";
import {
  NO_ACCESS, PERMISSIONS, can, canEverywhere, canIn, canOpen, isAdminTab, openTabs, type AdminTab, type Grant, type PermissionId, type StaffAccess,
} from "@/lib/access/permissions";

const plumber = { id: "plumber", tier: "trades" }, cleaning = { id: "cleaning", tier: "light" };
const staff = (...grants: Grant[]): StaffAccess => ({ global: false, groups: ["Ομάδα"], grants });
const grant = (permission: PermissionId, scopeType: Grant["scopeType"] = "all", scopeId = ""): Grant => ({ permission, scopeType, scopeId });
const global: StaffAccess = { global: true, groups: ["admin"], grants: [] };

test("without rights nothing is allowed, and only the first page opens", () => {
  for (const p of PERMISSIONS) {
    expect(can(NO_ACCESS, p.id), p.id).toBe(false);
    expect(canIn(NO_ACCESS, p.id, plumber), p.id).toBe(false);
  }
  expect(openTabs(NO_ACCESS)).toEqual(["overview"]);
});

test("a Global admin may do everything, everywhere", () => {
  for (const p of PERMISSIONS) expect(canEverywhere(global, p.id) && canIn(global, p.id, plumber), p.id).toBe(true);
  expect(openTabs(global)).toEqual(expect.arrayContaining(["staff", "history", "prices", "deals"]));
});

test("a right for one category or price group ends there", () => {
  const one = staff(grant("pros.view", "category", "plumber"));
  expect(canIn(one, "pros.view", plumber)).toBe(true);
  expect(canIn(one, "pros.view", cleaning)).toBe(false);
  expect(canEverywhere(one, "pros.view")).toBe(false);
  expect(can(one, "pros.view")).toBe(true);
  expect(canIn(one, "pros.status", plumber)).toBe(false);

  const group = staff(grant("prices.edit", "tier", "trades"));
  expect(canIn(group, "prices.edit", plumber)).toBe(true);
  expect(canIn(group, "prices.edit", cleaning)).toBe(false);
  // A category with the name of a price group must not open the group
  expect(canIn(staff(grant("pros.view", "category", "trades")), "pros.view", plumber)).toBe(false);
});

test("each right opens its own page and no other", () => {
  const opens: Partial<Record<PermissionId, AdminTab[]>> = {
    "pros.view": ["professionals"], "pros.hide": ["danger"], "reports.handle": ["reports"], "categories.edit": ["categories"],
    "prices.edit": ["prices"], "deals.forgive": ["deals"], "announcements.edit": ["announcements"], "appearance.edit": ["appearance"],
    "settings.edit": ["settings"], "coverage.view": ["coverage"], "stats.view": ["stats"], "inbox.read": ["inbox"],
  };
  for (const p of PERMISSIONS)
    expect(openTabs(staff(grant(p.id))).sort(), p.id).toEqual(["overview", ...(opens[p.id] ?? [])].sort());
});

test("staff and history are only for Global admins, even with every other right", () => {
  const all = staff(...PERMISSIONS.map((p) => grant(p.id)));
  expect(canOpen(all, "staff")).toBe(false);
  expect(canOpen(all, "history")).toBe(false);
});

test("every right that needs another one names one that exists, and that opens a page", () => {
  for (const p of PERMISSIONS.filter((x) => x.needs)) {
    expect(PERMISSIONS.some((x) => x.id === p.needs), p.id).toBe(true);
    expect(openTabs(staff(grant(p.needs!))).length, p.id).toBe(2);
  }
});

test("an address that is not a page of the admin is refused", () => {
  expect(isAdminTab("prices")).toBe(true);
  for (const wrong of ["constructor", "toString", "__proto__", "", null, 5, ["prices"]]) expect(isAdminTab(wrong), String(wrong)).toBe(false);
});
