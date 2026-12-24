// =============================================================
// scripts/parts.mjs: the parts that a buyer may leave out
// =============================================================
// In brand.json:  "without": ["referrals", "area-pages"]
//
// The part is taken OUT of the copy, not switched off with a setting: whoever
// did not buy it does not have its pages. Bought later, the copy is written
// again with the part in it.
//
// THE DATABASE is built from the same migrations, so the tables and functions of
// the part are there, closed: a last migration takes from everybody signed in the
// right to call them or write there. The buyer owns the database and could open
// them again; without the pages that gives them little. Say so when selling.
//
// Each part says:
//   remove     files or folders that go
//   add        new files, path and text
//   replace    files that others import: a quiet stand-in takes their place
//   keepOnly   a file of which only the named blocks stay, with its imports
//   dropLines  [file, piece, times], a line that goes, found by a piece of it
//   drop       [file, piece, inside, times], a whole block: from the line with
//              the piece (or, for a comment, the line after it) to where it
//              closes. `inside`: a text that tells it from similar blocks
//   edits      [file, from, to], where the above are not enough
//   close      { functions, tables, noRows }: what the database refuses to the
//              people of the site. functions: name and arguments, because a test
//              in the copy calls each one and must be refused. noRows: a table that other functions write
//              to; those rows are dropped in silence
//   texts      { el, en }: other words in messages/, by key
//   gone       words that must not be found in the copy any more
// A text that is not found exactly once (or `times`) stops everything: the
// page has changed since, and the part has to be looked at again. `drop` does
// not mind new colours or sizes inside the block, so prefer it.
//
// LOOKED AT AND LEFT IN, because other parts lean on them:
//   reviews    the rating is in search, in the profile and in the home texts
//   inbox      the contact form writes there and nowhere else
//   payments   the free period and the public profile depend on the subscription
// =============================================================

import bookings from "./part-bookings.mjs";

/** An id that belongs to nobody, for the calls that must be refused */
const NOBODY = "00000000-0000-4000-8000-000000000000";

export const PARTS = {
  bookings,

  "phone-notifications": {
    name: "Ειδοποιήσεις στο κινητό",
    remove: ["public/sw.js", "tests/e2e/11-phone-notifications.spec.ts", "supabase/functions/send-notification-emails/push.ts"],
    drop: [["supabase/functions/send-notification-emails/index.ts", "// Phones first: they are quicker"]],
    replace: {
      "components/push/PushKeeper.tsx": "// Phone notifications are not part of this site\nexport default function PushKeeper() { return null; }\n",
      "components/push/PushSwitch.tsx":
        "// Phone notifications are not part of this site\n" +
        'export function PushSetting(): null { return null; }\n' +
        'export function PushInvite(_props: { reason?: "answer" | "requests" | "news"; inApp?: boolean }): null { return null; }\n',
      "lib/push.ts":
        "// Phone notifications are not part of this site\n" +
        "export async function forgetPushDevice(): Promise<void> {}\n",
    },
    dropLines: [
      ["app/[locale]/privacy/page.tsx", "Αν ανοίξετε τις ειδοποιήσεις στο κινητό"],
      ["supabase/functions/send-notification-emails/index.ts", 'from "./push.ts"']],
    edits: [["supabase/functions/send-notification-emails/index.ts", "of the site to phones (push.ts) and as emails", "of the site as emails"]],
    close: {
      functions: { push_public_key: {}, save_push_device: { p_endpoint: "https://x.example", p_p256dh: "x", p_auth: "x" }, remove_push_device: { p_endpoint: "x" }, send_test_push: {} },
      tables: ["push_keys", "push_devices"],
    },
    gone: /pushManager|serviceWorker|save_push_device|push_devices|sendWaitingPushes/,
  },

  "referrals": {
    name: "Παραπομπές επαγγελματιών",
    replace: { "components/dashboard/ReferralsTab.tsx": "// Referrals are not part of this site\nexport default function ReferralsTab(_props: { proId: string; proSlug: string | null }): null { return null; }\n" },
    dropLines: [
      ["components/dashboard/DashboardNav.tsx", 'id: "referrals"'],
      ["app/[locale]/register/professional/page.tsx", "// ?ref= captures the referrer"],
      ["app/[locale]/register/professional/page.tsx", "const refSlug = "],
      ["app/[locale]/register/professional/page.tsx", "p_ref_slug:"]],
    // Registration itself can still name a referrer, so the table takes no rows
    close: { functions: { claim_referral: { ref_slug: "x", new_pro_id: NOBODY } }, tables: ["referrals"], noRows: ["referrals"] },
    gone: /register\/professional\?ref=|p_ref_slug|from\("referrals"\)/,
  },

  "business-pages": {
    name: "Σελίδες επιχειρήσεων με ομάδα",
    remove: ["app/[locale]/business"],
    replace: { "components/dashboard/BusinessPageEditor.tsx": "// Business pages are not part of this site\nexport default function BusinessPageEditor(_props: { professionalId: string; userId: string }): null { return null; }\n" },
    dropLines: [["components/dashboard/DashboardNav.tsx", 'id: "business"']],
    drop: [["app/[locale]/professional/[slug]/page.tsx", "{/* Their business page */}"], ["app/[locale]/professional/[slug]/page.tsx", "// The page of their business, if they made one"]],
    edits: [["app/[locale]/professional/[slug]/page.tsx", "licenceResult, businessResult]", "licenceResult]"]],
    close: { tables: ["business_pages", "team_members"] },
    gone: /from\("(team_members|business_pages)"\)/,
  },

  "area-pages": {
    name: "Σελίδες για το Google ανά υπηρεσία και πόλη",
    remove: ["app/[locale]/[category]", "tests/e2e/10-listed-pages.spec.ts"],
    edits: [
      ["app/sitemap.ts", "const cityEntries: MetadataRoute.Sitemap = categories.flatMap((cat) =>", "const cityEntries: MetadataRoute.Sitemap = ([] as typeof categories).flatMap((cat) =>"],
      ["tests/copy/01-visitor.spec.ts", ', "/plumber/kentro"', ""],
      ["tests/copy/07-user-text.spec.ts", ', "/electrician/kentro"', ""]],
    gone: /countRealPros/,
  },

  "staff-groups": {
    name: "Ομάδες προσωπικού και ιστορικό αλλαγών",
    // Everybody on the staff is then a Global admin, added in the database
    replace: {
      "components/admin/StaffTab.tsx":
        "// Staff groups are not part of this site\n" +
        "export type StaffOverview = object;\n" +
        "export default function StaffTab(_props: { data: StaffOverview; categories: object[]; me: string }): null { return null; }\n",
      "components/admin/HistoryTab.tsx":
        "// The history of changes is not part of this site\n" +
        "export type HistoryRow = object;\n" +
        "export const HISTORY_PER_PAGE = 1;\n" +
        "export const HISTORY_AREAS: Record<string, string> = {};\n" +
        "export default function HistoryTab(_props: { rows: HistoryRow[]; area: string | null; page: number; categoryNames: Record<string, string> }): null { return null; }\n",
    },
    dropLines: [
      ["lib/access/server.ts", "// Someone who was added by email"], ["lib/access/server.ts", 'rpc("accept_staff_invitations")'], ["lib/access/server.ts", "if (accepted.error)"],
      ["app/actions/staff.ts", "// ── Groups and members (Global admin)"], ["app/actions/staff.ts", "import type { Grant }"]],
    drop: [
      ...["saveGroup", "deleteGroup", "addMember", "removeMember", "cancelInvitation"].map((f) => ["app/actions/staff.ts", `export async function ${f}(`]),
      ["app/actions/staff.ts", '/** "added": has an account already'],
      ["app/[locale]/admin/page.tsx", 'if (tab === "staff") {'], ["app/[locale]/admin/page.tsx", 'if (tab === "history") {'],
      // The stories of groups; the one of the admin's tabs stays
      ...["Ο1", "Ο2", "Ο3", "Ο4"].map((n) => ["tests/copy/09-staff.spec.ts", `test("${n} `]),
      ["tests/copy/09-staff.spec.ts", "async function withLightModerator"]],
    close: {
      functions: {
        save_staff_group: { p_id: null, p_name: "x", p_description: "", p_grants: [] }, delete_staff_group: { p_id: NOBODY },
        add_staff_member: { p_email: "x@x.example", p_role_id: NOBODY }, remove_staff_member: { p_user_id: NOBODY, p_role_id: NOBODY },
        cancel_staff_invitation: { p_id: NOBODY }, accept_staff_invitations: {}, staff_overview: {}, staff_history: { p_area: null, p_limit: 1, p_offset: 0 },
      },
      tables: ["roles", "role_permissions", "user_roles", "staff_invitations"],
    },
    edits: [["lib/access/permissions.ts", "  const needs = TAB_NEEDS[tab];", '  if (tab === "staff" || tab === "history") return false; // not part of this site\n  const needs = TAB_NEEDS[tab];']],
    gone: /save_staff_group|add_staff_member|accept_staff_invitations/,
  },
};
