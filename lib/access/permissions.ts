// =============================================================
// lib/access/permissions.ts
// =============================================================
// Staff groups: who may do what, and where.
//
//   user → group → permission → place (everywhere, price groups, categories)
//
// The DATABASE decides (migration 028). What is here only shapes the
// menu and the buttons, so nobody sees one that would be refused.
//
// A new permission needs three things: a line here, a row in the table
// private.permissions, and a rule or function in the database that asks
// for it. List it only once its page exists: a right that does nothing
// is confusing.
// =============================================================

export type PermissionId =
  | "pros.view" | "pros.status" | "pros.hide" | "payments.verify" | "reports.handle"
  | "categories.edit" | "announcements.edit" | "appearance.edit" | "settings.edit"
  | "inbox.read" | "inbox.reply" | "licences.check" | "prices.edit" | "coverage.view" | "stats.view"
  | "deals.forgive" | "deals.give";

export interface Permission {
  id:      PermissionId;
  label:   string;
  hint:    string;
  /** Can be limited to some categories */
  scoped:  boolean;
  /** Can be limited to price groups, not to single categories */
  tierOnly?: true;
  /** Useless without this one, so choosing it brings it along */
  needs?:  PermissionId;
}

export const PERMISSIONS: Permission[] = [
  { id: "pros.view",          label: "Βλέπει επαγγελματίες",        hint: "Τη λίστα με όνομα, email, κατάσταση και συνδρομή.", scoped: true },
  { id: "pros.status",        label: "Ενεργοποιεί και αποκλείει",   hint: "Αποφασίζει ποιοι φαίνονται στο site.",              scoped: true, needs: "pros.view" },
  { id: "pros.hide",          label: "Κρύβει ένα επικίνδυνο προφίλ", hint: "Μόνο για κίνδυνο, ώσπου να αποφασίσει ένας Global admin. Δεν βλέπει λίστες, email ή τηλέφωνα.", scoped: false },
  { id: "licences.check",     label: "Ελέγχει άδειες",              hint: "Βλέπει αριθμό άδειας και τηλέφωνο, και τη σημειώνει ως ελεγμένη.", scoped: true, needs: "pros.view" },
  { id: "reports.handle",     label: "Χειρίζεται αναφορές",         hint: "Όσα αναφέρουν οι χρήστες. Μπορεί και να κατεβάσει μια κριτική.",       scoped: true },
  { id: "categories.edit",    label: "Αλλάζει κατηγορίες",          hint: "Όνομα, εικονίδιο, ανοιχτή ή κλειστή. Όχι την τιμή.", scoped: true },
  { id: "prices.edit",        label: "Αλλάζει τιμές συνδρομής",     hint: "Για ολόκληρες ομάδες τιμής. Δώσ' το σε πολύ λίγους.", scoped: true, tierOnly: true },
  { id: "deals.forgive",      label: "Συγχωρεί μικρή καθυστέρηση",  hint: "Κρατά την τιμή σε όποιον ανανέωσε λίγο αργά. Τις μέρες τις ορίζουν οι ρυθμίσεις.", scoped: false },
  { id: "deals.give",         label: "Δίνει συμφωνίες",             hint: "Δωρεάν θέση ή έκπτωση, και κάθε καθυστέρηση. Δώσ' το σε πολύ λίγους.", scoped: false, needs: "deals.forgive" },
  { id: "payments.verify",    label: "Επιβεβαιώνει πληρωμές",       hint: "Σημειώνει ότι μια συνδρομή πληρώθηκε.",             scoped: false, needs: "pros.view" },
  { id: "announcements.edit", label: "Γράφει ανακοινώσεις",         hint: "Τη γραμμή στην κορυφή κάθε σελίδας.",               scoped: false },
  { id: "appearance.edit",    label: "Αλλάζει την εμφάνιση",        hint: "Χρώματα και γραφικά του site.",                     scoped: false },
  { id: "settings.edit",      label: "Αλλάζει ρυθμίσεις",           hint: "Δωρεάν μήνες, όρια, προθεσμίες.",                   scoped: false },
  { id: "coverage.view",      label: "Βλέπει την κάλυψη",           hint: "Σε ποιες πόλεις λείπουν ποιες υπηρεσίες. Μόνο αριθμοί, κανένα όνομα.", scoped: false },
  { id: "stats.view",         label: "Βλέπει στατιστικά",           hint: "Αναζητήσεις, αιτήματα, χρόνος απάντησης. Μόνο αριθμοί, κανένα όνομα.", scoped: false },
  { id: "inbox.read",         label: "Βλέπει εισερχόμενα",          hint: "Όλα τα μηνύματα, με όνομα και email αποστολέα.",    scoped: false },
  { id: "inbox.reply",        label: "Απαντά σε μηνύματα",          hint: "Αναλαμβάνει, απαντά, γράφει σημειώσεις, κλείνει.",  scoped: false, needs: "inbox.read" },
];

export interface Grant {
  permission: string;
  scopeType:  "all" | "tier" | "category";
  /** Empty for "all" */
  scopeId:    string;
}

/** What the signed-in person may do, as my_staff_access() answers */
export interface StaffAccess {
  /** Member of the Global admin group: everything, everywhere */
  global: boolean;
  groups: string[];
  grants: Grant[];
}

export const NO_ACCESS: StaffAccess = { global: false, groups: [], grants: [] };

/** The Global admin group is stored as "admin" */
export const groupLabel = (name: string): string => (name === "admin" ? "Global admin" : name);

/** At least somewhere */
export function can(access: StaffAccess, permission: PermissionId): boolean {
  return access.global || access.grants.some((g) => g.permission === permission);
}

export function canEverywhere(access: StaffAccess, permission: PermissionId): boolean {
  return access.global || access.grants.some((g) => g.permission === permission && g.scopeType === "all");
}

/** In this category? */
export function canIn(access: StaffAccess, permission: PermissionId, category: { id: string; tier: string }): boolean {
  return canEverywhere(access, permission) || access.grants.some((g) => g.permission === permission
    && ((g.scopeType === "tier" && g.scopeId === category.tier) || (g.scopeType === "category" && g.scopeId === category.id)));
}

// ── Pages of the admin ────────────────────────────────────────
export type AdminTab =
  | "overview" | "stats" | "inbox" | "professionals" | "coverage" | "categories" | "prices" | "deals" | "reports" | "danger" | "announcements"
  | "appearance" | "settings" | "staff" | "history";

/** "any": everyone on the staff. "global": only Global admins. */
const TAB_NEEDS: Record<AdminTab, PermissionId | "any" | "global"> = {
  overview:      "any",
  stats:         "stats.view",
  inbox:         "inbox.read",
  professionals: "pros.view",
  coverage:      "coverage.view",
  categories:    "categories.edit",
  prices:        "prices.edit",
  deals:         "deals.forgive",
  reports:       "reports.handle",
  danger:        "pros.hide",
  announcements: "announcements.edit",
  appearance:    "appearance.edit",
  settings:      "settings.edit",
  staff:         "global",
  history:       "global",
};

export function canOpen(access: StaffAccess, tab: AdminTab): boolean {
  const needs = TAB_NEEDS[tab];
  if (needs === "any")    return true;
  if (needs === "global") return access.global;
  return can(access, needs);
}

export const openTabs = (access: StaffAccess): AdminTab[] =>
  (Object.keys(TAB_NEEDS) as AdminTab[]).filter((tab) => canOpen(access, tab));

export const isAdminTab = (value: unknown): value is AdminTab =>
  typeof value === "string" && Object.hasOwn(TAB_NEEDS, value);
