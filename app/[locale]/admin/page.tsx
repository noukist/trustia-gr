// =============================================================
// app/[locale]/admin/page.tsx
// =============================================================
// Admin panel — every member of a staff group sees their own part.
//
// ACCESS
//   1. No session              → /[locale]/login, and back here after it
//   2. Not in any staff group  → a short explanation
//   3. In a group              → the pages of lib/access/permissions.ts
//      that the group may open; professionals, reports and categories
//      only from the categories the group is limited to
//
// The rules of the database (migration 028) decide what can be read and
// written. The checks here keep the page from showing what would be
// refused, with one exception: active professionals are public, so the
// limit to some categories must be applied to that list here too.
//
// TABS (via ?tab= URL param)
//   stats         — searches, bookings, answers in numbers (migration 100)
//   overview      — platform stats and the person's groups
//   inbox         — contact form and emails to info@, shared (029, 040)
//   professionals — professionals table with status management
//   coverage      — which services are missing in which big cities (migration 065)
//   categories    — service categories
//   reports       — flagged professionals and disputed bookings
//   announcements — announcement bar CRUD
//   appearance    — colours and graphics, with live preview
//   settings      — platform_settings key-value editor
//   staff         — groups, members, invitations (Global admin)
//   history       — who changed what (Global admin)
// =============================================================

import CategoryLabel from "@/components/ui/CategoryLabel";
import type { Metadata }                     from "next";
import { redirect }                          from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createClient }                      from "@/lib/supabase/server";
import { CATEGORY_COLUMNS, CATEGORY_REQUEST_SUBJECT, TIER_NAME, TIER_ORDER, findCategory, type CategoryRow } from "@/lib/categories";
import { getCategories } from "@/lib/categories-server";
import {
  Users, BookOpen, Flag, Inbox, Star, Building2, ExternalLink, ShieldCheck
} from "lucide-react";

import AdminNav          from "@/components/admin/AdminNav";
import LicenceChecks     from "@/components/admin/LicenceChecks";
import ReportsTab, { type KeptPerson } from "@/components/admin/ReportsTab";
import DangerTab from "@/components/admin/DangerTab";
import ProfileCases, { type ProfileCase } from "@/components/admin/ProfileCases";
import AnnouncementsTab  from "@/components/admin/AnnouncementsTab";
import PricesTab from "@/components/admin/PricesTab";
import { PRICE_COLUMNS, toPlans, type PlanOption } from "@/lib/pricing";
import { STORED_PLANS, type StoredPlan } from "@/lib/constants";
import DemandList, { groupDemand, type DemandRow } from "@/components/admin/DemandList";
import CategoriesTab, { type CategoryRequest } from "@/components/admin/CategoriesTab";
import MissingPlaces, { type AddedPlaceRow, type MissingPlaceRow } from "@/components/admin/MissingPlaces";
import { settlementById } from "@/lib/settlements";
import type { MissingServiceRow } from "@/components/admin/MissingServices";
import AppearanceTab     from "@/components/admin/AppearanceTab";
import { DEFAULT_COLORS } from "@/lib/theme";
import { getThemeColors, THEME_SETTING_KEY } from "@/lib/theme-server";
import { getGraphics, GRAPHICS_SETTING_KEY } from "@/lib/graphics-server";
import { seasonOn } from "@/lib/graphics";
import { fetchAll } from "@/lib/supabase/fetch-all";
import Pager, { currentPage } from "@/components/ui/Pager";
import SettingsTab       from "@/components/admin/SettingsTab";
import TriagePanel       from "@/components/admin/TriagePanel";
import { TRIAGE_SETTING_KEY, isEnabled } from "@/lib/ai/settings";
import { connectedModel } from "@/lib/ai/triage/model";
import ProActions        from "@/components/admin/ProActions";
import StatsTab, { statsChoice, type Statistics } from "@/components/admin/StatsTab";
import StaffTab, { type StaffOverview } from "@/components/admin/StaffTab";
import InboxTab          from "@/components/admin/InboxTab";
import { BOXES, ENTRY_COLUMNS, INBOX_PER_PAGE, MESSAGE_COLUMNS, type Box, type InboxEntry, type InboxMessage } from "@/lib/inbox";
import HistoryTab, { HISTORY_AREAS, HISTORY_PER_PAGE, type HistoryRow } from "@/components/admin/HistoryTab";
import CoverageTab, { COVERAGE_ROWS, coverageChoice, type Coverage } from "@/components/admin/CoverageTab";
import DealsTab from "@/components/admin/DealsTab";
import type { DealsHome, FoundMember, MemberCard } from "@/lib/member-deals";
import Button            from "@/components/ui/Button";
import { getStaffAccess } from "@/lib/access/server";
import { can, canEverywhere, canIn, canOpen, groupLabel, isAdminTab, openTabs, type AdminTab } from "@/lib/access/permissions";
import { formatter } from "@/lib/format";

export const metadata: Metadata = {
  title: "Admin",
};

// ── Params types ──────────────────────────────────────────────
type PageParams       = Promise<{ locale: string }>;
type PageSearchParams = Promise<Record<string, string | string[] | undefined>>;

// ── DB row types ──────────────────────────────────────────────

interface DbSubscriptionRow {
  id:             string;
  tier:           string;
  billing_plan:   string;
  monthly_price:  number;
  total_amount:   number;
  payment_status: "pending" | "verified" | "failed" | "refunded";
  ends_at:        string;
}

interface DbProfessionalRow {
  id:            string;
  user_id:       string | null;
  slug:          string | null;
  first_name:    string;
  last_name:     string;
  category_id:   string;
  category_ids:  string[];
  status:        "pending" | "active" | "inactive" | "banned";
  profile_views: number;
  review_count:  number;
  rating:        number;
  created_at:    string;
  subscriptions: DbSubscriptionRow[] | null;
}

interface DbReportRow {
  id:          string;
  reason:      string;
  details:     string | null;
  status:      "pending" | "reviewed" | "resolved" | "dismissed";
  created_at:  string;
  professional_name: string | null;
  professional_slug: string | null;
  /** Only when the report is about a booking */
  booking_date:      string | null;
  booking_customer:  string | null;
  /** Only when the report is about one review (086, 105) */
  review_id:         string | null;
  review_rating:     number | null;
  review_text:       string | null;
  review_down:       string | null;
  kept?:       KeptPerson | null;
}

interface DbAnnouncement {
  id:         string;
  text_el:    string;
  text_en:    string | null;
  link_url:   string | null;
  created_at: string;
}

interface DbSetting {
  key:         string;
  value:       unknown;
  description: string | null;
}

// ── Payment badge style map ───────────────────────────────────
const PAYMENT_BADGE: Record<string, { bg: string; color: string; label: string }> = {
  pending:  { bg: "var(--color-warning-bg)", color: "var(--color-warning-text)", label: "Εκκρεμεί"     },
  verified: { bg: "var(--color-success-bg)", color: "var(--color-success-text)", label: "Πληρώθηκε"    },
  failed:   { bg: "var(--color-danger-bg)", color: "var(--color-danger-text)", label: "Απέτυχε"      },
  refunded: { bg: "var(--color-neutral-bg)", color: "var(--color-neutral-text)", label: "Επιστράφηκε"  },
};

const STATUS_BADGE: Record<string, { bg: string; color: string; label: string }> = {
  pending:  { bg: "var(--color-warning-bg)", color: "var(--color-warning-text)", label: "Εκκρεμεί"      },
  active:   { bg: "var(--color-success-bg)", color: "var(--color-success-text)", label: "Ενεργός"       },
  inactive: { bg: "var(--color-neutral-bg)", color: "var(--color-neutral-text)", label: "Ανενεργός"     },
  banned:   { bg: "var(--color-danger-bg)", color: "var(--color-danger-text)", label: "Αποκλεισμένος" },
};

/** "opened", never "called": a call we do not see. The people are of the last 12 months (migration 182) */
function openedPhone({ times, people }: { times: number; people: number }): string {
  const { count } = formatter(false);
  return `Άνοιξαν το τηλέφωνο ${count(times, ["φορά", "φορές"], ["time", "times"])}, ${count(people, ["άνθρωπος", "άνθρωποι"], ["person", "people"])}`;
}

/** Rows of the professionals table shown at once */
const PROS_PER_PAGE = 50;

// ── Page ──────────────────────────────────────────────────────
export default async function AdminPage({
  params,
  searchParams,
}: {
  params:       PageParams;
  searchParams: PageSearchParams;
}) {
  const { locale } = await params;
  const sp         = await searchParams;
  setRequestLocale(locale);
  const categories = await getCategories();

  const t        = await getTranslations("admin");
  const supabase = await createClient();

  // ── 1. Auth check ──────────────────────────────────────────
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    // Come back to the same tab after signing in
    const back = `/${locale}/admin${typeof sp.tab === "string" ? `?tab=${encodeURIComponent(sp.tab)}` : ""}`;
    redirect(`/${locale}/login?next=${encodeURIComponent(back)}`);
  }

  // ── 2. What may this person do ─────────────────────────────
  const access = await getStaffAccess(supabase);
  if (!access) {
    return (
      <div style={{ maxWidth: "520px", margin: "0 auto", padding: "4rem 1.25rem 6rem", textAlign: "center" }}>
        <ShieldCheck size={40} aria-hidden="true" style={{ margin: "0 auto 1rem", color: "var(--color-text-muted)" }} />
        <h1 style={{ margin: "0 0 0.75rem", fontSize: "1.375rem", fontWeight: 800 }}>Αυτή η σελίδα είναι για το προσωπικό</h1>
        <p style={{ margin: "0 0 1.5rem", lineHeight: 1.6, color: "var(--color-text-muted)", overflowWrap: "anywhere" }}>
          Ο λογαριασμός {user.email} δεν ανήκει σε καμία ομάδα. Αν σε πρόσθεσαν με άλλο email, αποσυνδέσου και μπες με εκείνο.
        </p>
        <Button href="/" variant="outline">Αρχική σελίδα</Button>
      </div>
    );
  }

  // ── 3. Read active tab ─────────────────────────────────────
  const asked: AdminTab = isAdminTab(sp.tab) ? sp.tab : "overview";
  const refused = !canOpen(access, asked);
  const tab: AdminTab = refused ? "overview" : asked;

  // ── 4. Fetch data for each tab ─────────────────────────────

  // Every category, switched off ones too: they say what a limited group reaches
  const { data: allCategories } = await supabase.from("categories").select(CATEGORY_COLUMNS).is("deleted_at", null).order("sort_order");
  const everyCategory = (allCategories ?? []) as unknown as CategoryRow[];

  // Only for the tabs that show them. In batches: Supabase returns at
  // most 1000 rows per request.
  const seesPros = can(access, "pros.view");
  const listPros = seesPros && (tab === "professionals" || tab === "overview");
  const { data: professionals } = !listPros ? { data: [] as DbProfessionalRow[] } : await fetchAll<DbProfessionalRow>((from, to) => {
    let query = supabase
      .from("professionals")
      .select(`
        id, user_id, slug, first_name, last_name,
        category_id, category_ids, status, profile_views, review_count, rating,
        created_at,
        subscriptions (
          id, tier, billing_plan, monthly_price, total_amount,
          payment_status, ends_at
        )
      `)
      .is("deleted_at", null); // who deleted the account is no longer somebody to manage
    if (!canEverywhere(access, "pros.view")) query = query.in("category_id", everyCategory.filter((c) => canIn(access, "pros.view", c)).map((c) => c.id));
    return query
      .order("created_at", { ascending: false })
      .order("id")
      // Newest first: the page shows subscriptions[0], and a renewal adds a row
      .order("created_at", { referencedTable: "subscriptions", ascending: false })
      .range(from, to)
      .returns<DbProfessionalRow[]>();
  });

  // ── Profiles that wait for a person (migrations 155, 156) ──
  let cases: ProfileCase[] = [];
  if (can(access, "pros.status") && (tab === "professionals" || tab === "overview")) {
    const { data, error } = await supabase.rpc("staff_profile_cases");
    if (error) console.error("[admin] cases:", error.message);
    cases = (data ?? []) as ProfileCase[];
  }

  // ── Reports tab data ───────────────────────────────────────
  // About professionals and about bookings; the function knows which ones
  // this person may handle (migration 028)
  let reports: DbReportRow[] = [];
  if (tab === "reports" || (tab === "overview" && can(access, "reports.handle"))) {
    const { data, error } = await supabase.rpc("staff_reports");
    if (error) console.error("[admin] reports:", error.message);
    reports = (data ?? []) as DbReportRow[];
    // Danger from somebody who then deleted the account: only a Global admin gets rows (159)
    if (tab === "reports") {
      const { data: people, error: failed } = await supabase.rpc("staff_danger_people");
      if (failed) console.error("[admin] danger people:", failed.message);
      const kept = new Map(((people ?? []) as KeptPerson[]).map((p) => [p.report_id, p]));
      reports = reports.map((r) => ({ ...r, kept: kept.get(r.id) ?? null }));
    }
  }

  // ── Announcements tab data ─────────────────────────────────
  let announcements: DbAnnouncement[] = [];
  if (tab === "announcements") {
    const { data } = await supabase
      .from("announcements")
      .select("id, text_el, text_en, link_url, created_at")
      .order("created_at", { ascending: false });
    announcements = (data ?? []) as DbAnnouncement[];
  }

  // ── Settings tab data ──────────────────────────────────────
  let settings: DbSetting[] = [];
  let triageUsage: { day: number; month: number } | null = null;
  if (tab === "settings") {
    const { data } = await supabase
      .from("platform_settings")
      .select("key, value, description")
      .not("key", "in", `(${THEME_SETTING_KEY},${GRAPHICS_SETTING_KEY})`) // edited in the "Εμφάνιση" tab, not as raw JSON
      .order("key");
    settings = (data ?? []) as DbSetting[];
    if (connectedModel()) triageUsage = (await supabase.rpc("ai_usage", { p_feature: "triage" })).data;
  }

  // ── Categories tab data ────────────────────────────────────
  let categoryRequests: CategoryRequest[] = [];
  let missingServices: MissingServiceRow[] = [];
  let demand: ReturnType<typeof groupDemand> | null = null; // only a Global admin may read the requests
  const prosPerCategory: Record<string, number> = {};
  let missingPlaces: MissingPlaceRow[] = [];
  let addedPlaces: AddedPlaceRow[] = [];
  if (tab === "categories") {
    const [counts, requests, villages, added, missing, wanted] = await Promise.all([
      supabase.rpc("staff_category_counts"),
      supabase.from("contact_messages").select("id, name, message, created_at")
        .eq("subject", CATEGORY_REQUEST_SUBJECT).neq("status", "closed").order("created_at", { ascending: false }).limit(30),
      supabase.rpc("staff_missing_places"),
      supabase.from("service_areas").select("id, name, place").not("name", "is", null).order("name").limit(500),
      supabase.rpc("staff_missing_services"),
      access.global
        ? supabase.from("notification_requests").select("category_id, location, email, notified_at").order("created_at", { ascending: false }).limit(1000)
        : null,
    ]);
    // The names are in our own list; a number that is no village is passed over
    missingPlaces = ((villages.data ?? []) as { settlement_id: number; times: number; last_at: string; hidden: boolean }[]).flatMap((row) => {
      const village = settlementById(`gn-${row.settlement_id}`);
      return village ? [{ id: row.settlement_id, name: village.name, where: village.where, times: row.times, last_at: row.last_at, hidden: row.hidden }] : [];
    });
    addedPlaces = (added.data ?? []).map((a) => ({ id: Number(a.id.slice(3)), name: a.name as string, where: (a.place as string | null) ?? "" }));
    if (missing.error) console.error("[admin] missing services:", missing.error.message);
    missingServices = (missing.data ?? []) as MissingServiceRow[];
    if (wanted?.error) console.error("[admin] demand not read:", wanted.error.message);
    else if (wanted) demand = groupDemand(wanted.data as DemandRow[]);
    categoryRequests = (requests.data ?? []) as CategoryRequest[];
    for (const c of (counts.data ?? []) as { category_id: string; professionals: number }[]) prosPerCategory[c.category_id] = Number(c.professionals);
  }

  // ── Prices tab data ────────────────────────────────────────
  // Straight from the table: the cached ones may be minutes old
  let plans: PlanOption[] | null = null;
  if (tab === "prices") {
    const { data, error } = await supabase.from("subscription_prices").select(PRICE_COLUMNS);
    if (error) console.error("[admin] prices not read:", error.message);
    else plans = toPlans(data);
  }

  // ── Coverage tab data ──────────────────────────────────────
  const cover = coverageChoice(sp);
  let coverage: Coverage | null = null;
  if (tab === "coverage") {
    const { data, error } = await supabase.rpc("coverage_gaps", {
      p_goal: cover.goal, p_km: cover.km, p_demo: cover.demo, p_city: cover.city, p_limit: cover.city ? 60 : COVERAGE_ROWS,
    });
    if (error) console.error("[admin] coverage:", error.message);
    coverage = data as Coverage | null;
  }

  // ── Statistics tab data ────────────────────────────────────
  const statsAsked = statsChoice(sp);
  let statistics: Statistics | null = null;
  if (tab === "stats") {
    const { data, error } = await supabase.rpc("owner_statistics", { p_days: statsAsked.days, p_demo: statsAsked.demo });
    if (error) console.error("[admin] stats:", error.message);
    statistics = data as Statistics | null;
  }

  // ── Deals tab data ─────────────────────────────────────────
  let deals: DealsHome | null = null;
  let member: MemberCard | null = null;
  let found: FoundMember[] = [];
  const memberId = typeof sp.pro === "string" ? sp.pro : null;
  const dealsQuery = typeof sp.q === "string" ? sp.q.trim().slice(0, 60) : "";
  if (tab === "deals") {
    const [home, one, some] = await Promise.all([
      supabase.rpc("staff_deals"),
      memberId ? supabase.rpc("staff_member", { p_professional_id: memberId }) : null,
      dealsQuery ? supabase.rpc("staff_find_member", { p_text: dealsQuery }) : null,
    ]);
    if (home.error) console.error("[admin] deals:", home.error.message);
    deals  = home.data as DealsHome | null;
    member = (one?.data ?? null) as MemberCard | null;   // a broken id in the address gives an error: not found
    found  = (some?.data ?? []) as FoundMember[];
  }

  // ── Appearance tab data ────────────────────────────────────
  let sampleSlug: string | undefined;
  if (tab === "appearance") {
    const { data } = await supabase.from("professionals").select("slug").eq("status", "active").is("deleted_at", null).not("slug", "is", null).limit(1);
    sampleSlug = data?.[0]?.slug ?? undefined;
  }

  // ── Staff and history tab data ─────────────────────────────
  let staff: StaffOverview | null = null;
  if (tab === "staff") {
    const { data, error } = await supabase.rpc("staff_overview");
    if (error) console.error("[admin] staff:", error.message);
    staff = data as StaffOverview | null;
  }
  const area        = typeof sp.area === "string" && Object.hasOwn(HISTORY_AREAS, sp.area) ? sp.area : null;
  const historyPage = Math.max(1, parseInt(String(sp.page ?? ""), 10) || 1);
  let history: HistoryRow[] = [];
  if (tab === "history") {
    const { data, error } = await supabase.rpc("staff_history", { p_area: area, p_limit: HISTORY_PER_PAGE, p_offset: (historyPage - 1) * HISTORY_PER_PAGE });
    if (error) console.error("[admin] history:", error.message);
    history = (data ?? []) as HistoryRow[];
  }

  // ── Inbox: the number in the menu on every tab, the rest on its own ──
  const seesInbox = can(access, "inbox.read");
  const inBox = (b: Box, count: boolean) => {
    const query = supabase.from("contact_messages").select(count ? "id" : MESSAGE_COLUMNS, { count: "exact", head: count });
    return b === "new"  ? query.eq("status", "new")
      : b === "closed"  ? query.eq("status", "closed")
      : b === "mine"    ? query.eq("assigned_to", user.id).in("status", ["open", "waiting"])
      : query.in("status", ["open", "waiting"]);
  };
  const newMessages = seesInbox ? (await inBox("new", true)).count ?? 0 : 0;

  const box: Box  = typeof sp.box === "string" && Object.hasOwn(BOXES, sp.box) ? (sp.box as Box) : "new";
  const inboxPage = Math.max(1, parseInt(String(sp.page ?? ""), 10) || 1);
  let inboxRows: InboxMessage[] = [], inboxTotal = 0;
  let inboxCounts: Partial<Record<Box, number>> = {};
  let openMessage: InboxMessage | "gone" | null = null;
  let inboxEntries: InboxEntry[] = [], otherMessages: InboxMessage[] = [];
  if (tab === "inbox") {
    const from = (inboxPage - 1) * INBOX_PER_PAGE;
    const [list, mine, inProgress] = await Promise.all([
      inBox(box, false).order("last_activity_at", { ascending: false }).order("id").range(from, from + INBOX_PER_PAGE - 1),
      inBox("mine", true),
      inBox("open", true),
    ]);
    // Past the last page, for example after closing the only message there
    if (inboxPage > 1 && !list.data?.length) redirect(`/${locale}/admin?tab=inbox&box=${box}`);
    if (list.error) console.error("[admin] inbox:", list.error.message);
    inboxRows   = (list.data ?? []) as unknown as InboxMessage[];
    inboxTotal  = list.count ?? 0;
    inboxCounts = { new: newMessages, mine: mine.count ?? 0, open: inProgress.count ?? 0 };

    if (typeof sp.m === "string") {
      // A broken id in the address gives an error and no row: "gone" as well
      const { data: one } = await supabase.from("contact_messages").select(MESSAGE_COLUMNS).eq("id", sp.m).maybeSingle<InboxMessage>();
      openMessage = one ?? "gone";
      if (one) {
        const [entries, others] = await Promise.all([
          supabase.from("contact_message_entries").select(ENTRY_COLUMNS).eq("message_id", one.id).order("created_at"),
          supabase.from("contact_messages").select(MESSAGE_COLUMNS).eq("email", one.email).neq("id", one.id).order("created_at", { ascending: false }).limit(10),
        ]);
        inboxEntries  = (entries.data ?? []) as InboxEntry[];
        otherMessages = (others.data ?? []) as unknown as InboxMessage[];
      }
    }
  }

  // ── 5. Overview stats ──────────────────────────────────────
  const total         = professionals.length;
  const activeCount   = professionals.filter((p) => p.status === "active").length;
  // An amount of 0 is a free place (migration 125): nobody waits for that money
  const waitsPayment  = (p: DbProfessionalRow) => !!p.subscriptions?.some((s) => s.payment_status === "pending" && Number(s.total_amount) !== 0);
  const pendingCount  = professionals.filter(waitsPayment).length;
  const bannedCount   = professionals.filter((p) => p.status === "banned").length;
  const pendingReports = reports.filter((r) => r.status === "pending").length;

  // Customer count (overview only)
  let customerCount = 0;
  let bookingCount  = 0;
  if (tab === "overview" && access.global) {
    const [custRes, bookRes] = await Promise.all([
      supabase.from("customers").select("id", { count: "exact", head: true }),
      supabase.from("bookings").select("id", { count: "exact", head: true }),
    ]);
    customerCount = custRes.count ?? 0;
    bookingCount  = bookRes.count ?? 0;
  }

  const tierOf = (id: string) => everyCategory.find((c) => c.id === id)?.tier ?? "";

  // ── 6. Filter professionals table ─────────────────────────
  const proFilter = (sp["pro-filter"] as string) ?? "all";
  const visiblePros = proFilter === "pending"
    ? professionals.filter(waitsPayment)
    : proFilter === "banned"
    ? professionals.filter((p) => p.status === "banned")
    : professionals;
  const proPages  = Math.ceil(visiblePros.length / PROS_PER_PAGE);
  const proPage   = currentPage(String(sp.page ?? ""), proPages);
  const shownPros = visiblePros.slice((proPage - 1) * PROS_PER_PAGE, proPage * PROS_PER_PAGE);

  // Emails are closed to direct reading. This function gives them for the
  // categories where the person may see professionals (migrations 032, 034).
  const emailOf   = new Map<string, string | null>();
  const withEmail = !seesPros ? [] : tab === "overview" ? professionals.slice(0, 5) : tab === "professionals" ? shownPros : [];
  if (withEmail.length) {
    const { data, error } = await supabase.rpc("professional_contacts").select("id, email").in("id", withEmail.map((p) => p.id));
    if (error) console.error("[admin] contacts:", error.message);
    // The client has no types for our functions and takes one row and many for the same
    for (const c of (data ?? []) as unknown as { id: string; email: string | null }[]) emailOf.set(c.id, c.email);
  }

  // "Who told you about us?", asked at the registration (migration 135)
  const heardFrom = new Map<string, string>();
  if (tab === "professionals" && shownPros.length) {
    const { data, error } = await supabase.from("professional_sources").select("professional_id, heard_from").in("professional_id", shownPros.map((p) => p.id));
    if (error) console.error("[admin] who told them:", error.message);
    for (const s of data ?? []) heardFrom.set(s.professional_id, s.heard_from);
  }

  // How often their phone was opened, and by how many people (migration 182).
  // The professionals themselves read only the first number
  const opened = new Map<string, { times: number; people: number }>();
  if (tab === "professionals" && shownPros.length) {
    const { data, error } = await supabase.rpc("staff_phone_counts", { p_ids: shownPros.map((p) => p.id) });
    if (error) console.error("[admin] opened phones:", error.message);
    for (const o of (data ?? []) as { id: string; times: number; people: number }[]) opened.set(o.id, o);
  }

  // ── Render ─────────────────────────────────────────────────
  return (
    <div
      style={{
        display:         "flex",
        minHeight:       "calc(100vh - 64px)",
        backgroundColor: "var(--color-bg-light)",
      }}
    >
      {/* Sidebar */}
      <AdminNav tab={tab} tabs={openTabs(access)} newMessages={newMessages} />

      {/* Main content */}
      <div
        style={{
          flex:       1,
          padding:    "2rem 1.5rem 5rem",
          minWidth:   0,
        }}
      >
        <div style={{ maxWidth: "1100px", margin: "0 auto" }}>
          {/* The overview shows its own main heading; the other tabs get one for screen readers */}
          {tab !== "overview" && <h1 className="sr-only">Διαχείριση</h1>}

          {/* ══════════════════════════════════════════════════
              TAB: OVERVIEW
          ══════════════════════════════════════════════════ */}
          {tab === "overview" && (
            <div>
              <div style={{ marginBottom: "1.75rem" }}>
                <h1 style={{ fontSize: "clamp(1.25rem, 4vw, 1.75rem)", fontWeight: 800, color: "var(--color-text)", margin: "0 0 0.3rem", letterSpacing: "-0.025em" }}>
                  {t("title")}
                </h1>
                <p style={{ color: "var(--color-text-muted)", margin: 0, fontSize: "0.9rem" }}>
                  {t("subtitle")}
                </p>
              </div>

              {refused && (
                <p role="alert" style={{ margin: "0 0 1.25rem", padding: "0.875rem 1.125rem", backgroundColor: "var(--color-accent-bg)", borderRadius: "10px", fontSize: "0.9375rem" }}>
                  Η ομάδα σου δεν έχει πρόσβαση σε αυτή τη σελίδα.
                </p>
              )}
              {!access.global && (
                <p style={{ margin: "0 0 1.5rem", fontSize: "0.9375rem", lineHeight: 1.6 }}>
                  {access.groups.length === 1 ? "Η ομάδα σου" : "Οι ομάδες σου"}: <b>{access.groups.map(groupLabel).join(", ")}</b>. Στο μενού βλέπεις μόνο τις σελίδες που σε αφορούν.
                </p>
              )}

              {/* Stats grid: each number for whoever may open its page */}
              <div
                style={{
                  display:             "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
                  gap:                 "1rem",
                  marginBottom:        "2rem",
                }}
              >
                {[
                  { on: seesInbox, label: "Νέα μηνύματα",       value: newMessages,   accent: "var(--color-primary-text)", icon: <Inbox      size={18} /> },
                  { on: seesPros, label: "Επαγγελματίες",      value: total,         accent: "var(--color-primary-text)", icon: <Users      size={18} /> },
                  { on: can(access, "pros.status"), label: "Προφίλ που περιμένουν", value: cases.length, accent: "var(--color-warning-text)", icon: <Users size={18} /> },
                  { on: access.global, label: "Πελάτες",             value: customerCount, accent: "var(--color-violet-text)",              icon: <Users      size={18} /> },
                  { on: access.global, label: "Κρατήσεις",           value: bookingCount,  accent: "var(--color-info-text)",              icon: <BookOpen   size={18} /> },
                  { on: can(access, "payments.verify"), label: "Πληρωμές που περιμένουν",     value: pendingCount,  accent: "var(--color-warning-text)",              icon: <Star       size={18} /> },
                  { on: can(access, "reports.handle"), label: "Αναφορές που περιμένουν",     value: pendingReports, accent: "var(--color-danger-text)",             icon: <Flag       size={18} /> },
                  { on: seesPros, label: "Αποκλεισμένοι",      value: bannedCount,   accent: "var(--color-neutral-text)",              icon: <Building2  size={18} /> },
                ].filter((stat) => stat.on).map(({ label, value, accent, icon }) => (
                  <div
                    key={label}
                    style={{
                      backgroundColor: "var(--color-bg-elevated)",
                      border:          "1.5px solid var(--color-border)",
                      borderRadius:    "14px",
                      padding:         "1.125rem 1.25rem",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.5rem" }}>
                      <span style={{ color: accent }}>{icon}</span>
                      <p style={{ fontSize: "0.725rem", fontWeight: 700, color: "var(--color-text-muted)", textTransform: "uppercase", letterSpacing: "0.07em", margin: 0 }}>
                        {label}
                      </p>
                    </div>
                    <p style={{ fontSize: "1.875rem", fontWeight: 800, color: accent, margin: 0 }}>
                      {value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Recent professionals (last 5) */}
              {seesPros && professionals.length > 0 && <div style={{ marginBottom: "2rem" }}>
                <h2 style={{ fontSize: "1rem", fontWeight: 700, color: "var(--color-text)", margin: "0 0 0.875rem" }}>
                  Τελευταίες Εγγραφές
                </h2>
                <div
                  style={{
                    backgroundColor: "var(--color-bg-elevated)",
                    border:          "1.5px solid var(--color-border)",
                    borderRadius:    "14px",
                    overflow:        "hidden",
                  }}
                >
                  {professionals.slice(0, 5).map((pro, idx) => {
                    const sub   = pro.subscriptions?.[0];
                    const sbadge = STATUS_BADGE[pro.status] ?? STATUS_BADGE.pending;
                    const isLast = idx === Math.min(4, professionals.length - 1);
                    return (
                      <div
                        key={pro.id}
                        style={{
                          display:      "flex",
                          alignItems:   "center",
                          gap:          "1rem",
                          padding:      "0.875rem 1.25rem",
                          borderBottom: isLast ? "none" : "1px solid var(--color-border)",
                          flexWrap:     "wrap",
                        }}
                      >
                        <div style={{ flex: 1, minWidth: "160px" }}>
                          <p style={{ margin: "0 0 0.1rem", fontWeight: 700, fontSize: "0.875rem", color: "var(--color-text)" }}>
                            {pro.first_name} {pro.last_name}
                          </p>
                          <p style={{ margin: 0, fontSize: "0.775rem", color: "var(--color-text-muted)", overflowWrap: "anywhere" }}>
                            {emailOf.get(pro.id)}
                          </p>
                        </div>
                        <span
                          style={{
                            padding:         "0.2rem 0.6rem",
                            borderRadius:    "99px",
                            fontSize:        "0.725rem",
                            fontWeight:      700,
                            backgroundColor: sbadge.bg,
                            color:           sbadge.color,
                          }}
                        >
                          {sbadge.label}
                        </span>
                        <span style={{ fontSize: "0.775rem", color: "var(--color-text-muted)" }}>
                          {sub ? TIER_NAME[sub.tier as keyof typeof TIER_NAME] ?? sub.tier : "—"} · {formatter(false).short(pro.created_at)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>}
            </div>
          )}

          {/* ══════════════════════════════════════════════════
              TAB: PROFESSIONALS
          ══════════════════════════════════════════════════ */}
          {tab === "professionals" && (
            <div>
              <div style={{ marginBottom: "1.5rem" }}>
                <h2 style={{ fontSize: "1.25rem", fontWeight: 800, color: "var(--color-text)", margin: "0 0 0.25rem" }}>
                  Επαγγελματίες
                </h2>
                <p style={{ color: "var(--color-text-muted)", fontSize: "0.875rem", margin: 0 }}>
                  {total} εγγεγραμμένοι · {activeCount} ενεργοί · {bannedCount} αποκλεισμένοι
                </p>
              </div>

              {/* Licences that wait for a check (migrations 035, 037) */}
              <ProfileCases cases={cases} global={access.global} />
              {can(access, "licences.check") && <LicenceChecks />}

              {/* Filter pills */}
              <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1.25rem", flexWrap: "wrap" }}>
                {[
                  { key: "all",     label: "Όλοι"             },
                  { key: "pending", label: "Πληρωμές που περιμένουν" },
                  { key: "banned",  label: "Αποκλεισμένοι"    },
                ].map(({ key, label }) => {
                  const active = proFilter === key;
                  return (
                    <a
                      key={key}
                      href={`?tab=professionals&pro-filter=${key}`}
                      style={{
                        padding:         "0.375rem 1rem",
                        borderRadius:    "99px",
                        fontSize:        "0.85rem",
                        fontWeight:      600,
                        textDecoration:  "none",
                        backgroundColor: active ? "var(--color-primary-fill)" : "var(--color-bg-elevated)",
                        color:           active ? "#fff" : "var(--color-text)",
                        border:          `1.5px solid ${active ? "var(--color-primary)" : "var(--color-border)"}`,
                      }}
                    >
                      {label}
                    </a>
                  );
                })}
              </div>

              {/* Table */}
              <div
                style={{
                  backgroundColor: "var(--color-bg-elevated)",
                  border:          "1.5px solid var(--color-border)",
                  borderRadius:    "16px",
                  overflow:        "hidden",
                }}
              >
                {!visiblePros.length ? (
                  <div style={{ padding: "3rem", textAlign: "center", color: "var(--color-text-muted)" }}>
                    {t("noResults")}
                  </div>
                ) : (
                  <div style={{ overflowX: "auto", position: "relative" }}>
                    {/* "relative" keeps the hidden heading of the last column inside: without it the whole page scrolls sideways */}
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem" }}>
                      <thead>
                        <tr style={{ backgroundColor: "var(--color-bg-light)", borderBottom: "1.5px solid var(--color-border)" }}>
                          {/* Name — always visible */}
                          <th style={{ padding: "0.875rem", textAlign: "left", fontWeight: 700, color: "var(--color-text-muted)", fontSize: "0.725rem", textTransform: "uppercase", letterSpacing: "0.06em", whiteSpace: "nowrap" }}>
                            Όνομα
                          </th>
                          {/* Email — hidden on mobile */}
                          <th className="hidden sm:table-cell" style={{ padding: "0.875rem", textAlign: "left", fontWeight: 700, color: "var(--color-text-muted)", fontSize: "0.725rem", textTransform: "uppercase", letterSpacing: "0.06em", whiteSpace: "nowrap" }}>
                            Email
                          </th>
                          {/* Category — hidden on mobile */}
                          <th className="hidden sm:table-cell" style={{ padding: "0.875rem", textAlign: "left", fontWeight: 700, color: "var(--color-text-muted)", fontSize: "0.725rem", textTransform: "uppercase", letterSpacing: "0.06em", whiteSpace: "nowrap" }}>
                            Κατηγορία
                          </th>
                          {/* Status — always visible */}
                          <th style={{ padding: "0.875rem", textAlign: "left", fontWeight: 700, color: "var(--color-text-muted)", fontSize: "0.725rem", textTransform: "uppercase", letterSpacing: "0.06em", whiteSpace: "nowrap" }}>
                            Κατάσταση
                          </th>
                          {/* Subscription — hidden on mobile */}
                          <th className="hidden md:table-cell" style={{ padding: "0.875rem", textAlign: "left", fontWeight: 700, color: "var(--color-text-muted)", fontSize: "0.725rem", textTransform: "uppercase", letterSpacing: "0.06em", whiteSpace: "nowrap" }}>
                            Συνδρομή
                          </th>
                          {/* Payment — hidden on mobile */}
                          <th className="hidden sm:table-cell" style={{ padding: "0.875rem", textAlign: "left", fontWeight: 700, color: "var(--color-text-muted)", fontSize: "0.725rem", textTransform: "uppercase", letterSpacing: "0.06em", whiteSpace: "nowrap" }}>
                            Πληρωμή
                          </th>
                          {/* Rating — hidden on mobile */}
                          <th className="hidden md:table-cell" style={{ padding: "0.875rem", textAlign: "left", fontWeight: 700, color: "var(--color-text-muted)", fontSize: "0.725rem", textTransform: "uppercase", letterSpacing: "0.06em", whiteSpace: "nowrap" }}>
                            Κρατήσεις
                          </th>
                          {/* Date — hidden on mobile */}
                          <th className="hidden md:table-cell" style={{ padding: "0.875rem", textAlign: "left", fontWeight: 700, color: "var(--color-text-muted)", fontSize: "0.725rem", textTransform: "uppercase", letterSpacing: "0.06em", whiteSpace: "nowrap" }}>
                            Εγγραφή
                          </th>
                          {/* Actions — always visible */}
                          <th style={{ padding: "0.875rem", textAlign: "left", fontWeight: 700, color: "var(--color-text-muted)", fontSize: "0.725rem", textTransform: "uppercase", letterSpacing: "0.06em", whiteSpace: "nowrap" }}>
                            <span className="sr-only">Ενέργειες</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {shownPros.map((pro, idx) => {
                          const sub       = pro.subscriptions?.[0];
                          const payStatus = sub?.payment_status;
                          const isFree    = payStatus === "pending" && Number(sub?.total_amount) === 0;
                          const pbadge    = isFree ? { ...PAYMENT_BADGE.verified, label: "Δωρεάν" } : payStatus ? PAYMENT_BADGE[payStatus] : null;
                          const sbadge    = STATUS_BADGE[pro.status] ?? STATUS_BADGE.pending;
                          const cat       = findCategory(categories, pro.category_id);
                          const isLast    = idx === shownPros.length - 1;

                          return (
                            <tr
                              key={pro.id}
                              style={{ borderBottom: isLast ? "none" : "1px solid var(--color-border)" }}
                            >
                              {/* Name + profile link — always visible */}
                              <td style={{ padding: "0.875rem", fontWeight: 600, color: "var(--color-text)" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                                  {pro.first_name} {pro.last_name}
                                  {pro.slug && (
                                    <a
                                      href={`/${locale}/professional/${pro.slug}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      aria-label={`Προφίλ: ${pro.first_name} ${pro.last_name}`}
                                      style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, width: "24px", height: "24px", margin: "-6px 0", color: "var(--color-text-muted)" }}
                                    >
                                      <ExternalLink size={14} aria-hidden="true" />
                                    </a>
                                  )}
                                </div>
                                {heardFrom.has(pro.id) && (
                                  <span style={{ display: "block", maxWidth: "16rem", overflowWrap: "anywhere", fontSize: "0.775rem", fontWeight: 400, color: "var(--color-text-muted)" }}>
                                    Ποιος μίλησε για εμάς: {heardFrom.get(pro.id)}
                                  </span>
                                )}
                                {!!opened.get(pro.id)?.times && (
                                  <span style={{ display: "block", fontSize: "0.775rem", fontWeight: 400, color: "var(--color-text-muted)" }}>
                                    {openedPhone(opened.get(pro.id)!)}
                                  </span>
                                )}
                              </td>

                              {/* Email — hidden on mobile */}
                              <td className="hidden sm:table-cell" style={{ padding: "0.875rem", color: "var(--color-text-muted)", fontSize: "0.8rem" }}>
                                {emailOf.get(pro.id)}
                              </td>

                              {/* Category — hidden on mobile */}
                              <td className="hidden sm:table-cell" style={{ padding: "0.875rem", color: "var(--color-text-muted)", whiteSpace: "nowrap", fontSize: "0.8rem" }}>
                                <CategoryLabel id={cat?.id}>{cat?.nameEl ?? pro.category_id}</CategoryLabel>
                                {pro.category_ids.slice(1).map((id) => <span key={id} style={{ display: "block" }}>+ {findCategory(categories, id)?.nameEl ?? id}</span>)}
                              </td>

                              {/* Status badge — always visible */}
                              <td style={{ padding: "0.875rem", whiteSpace: "nowrap" }}>
                                <span
                                  style={{
                                    padding:         "0.2rem 0.55rem",
                                    borderRadius:    "99px",
                                    fontSize:        "0.725rem",
                                    fontWeight:      700,
                                    backgroundColor: sbadge.bg,
                                    color:           sbadge.color,
                                  }}
                                >
                                  {sbadge.label}
                                </span>
                              </td>

                              {/* Subscription — hidden on mobile */}
                              <td className="hidden md:table-cell" style={{ padding: "0.875rem", color: "var(--color-text-muted)", fontSize: "0.8rem", whiteSpace: "nowrap" }}>
                                {sub ? `${TIER_NAME[sub.tier as keyof typeof TIER_NAME] ?? sub.tier} · ${STORED_PLANS[sub.billing_plan as StoredPlan]} μήνες` : "—"}
                              </td>

                              {/* Payment badge — hidden on mobile */}
                              <td className="hidden sm:table-cell" style={{ padding: "0.875rem" }}>
                                {pbadge ? (
                                  <span
                                    style={{
                                      padding:         "0.2rem 0.55rem",
                                      borderRadius:    "99px",
                                      fontSize:        "0.725rem",
                                      fontWeight:      700,
                                      backgroundColor: pbadge.bg,
                                      color:           pbadge.color,
                                      whiteSpace:      "nowrap",
                                    }}
                                  >
                                    {pbadge.label}
                                  </span>
                                ) : "—"}
                              </td>

                              {/* Rating — hidden on mobile */}
                              <td className="hidden md:table-cell" style={{ padding: "0.875rem", color: "var(--color-text-muted)", fontSize: "0.8rem", whiteSpace: "nowrap" }}>
                                {pro.review_count > 0
                                  ? `★ ${formatter(false).rating(pro.rating)} (${pro.review_count})`
                                  : "—"}
                              </td>

                              {/* Date — hidden on mobile */}
                              <td className="hidden md:table-cell" style={{ padding: "0.875rem", color: "var(--color-text-muted)", fontSize: "0.775rem", whiteSpace: "nowrap" }}>
                                {formatter(false).short(pro.created_at)}
                              </td>

                              {/* Actions — always visible */}
                              <td style={{ padding: "0.875rem", whiteSpace: "nowrap" }}>
                                <ProActions
                                  key={`${pro.status}-${payStatus}`}
                                  id={pro.id}
                                  name={`${pro.first_name} ${pro.last_name}`}
                                  status={pro.status}
                                  waitingPayment={sub && payStatus === "pending" && !isFree ? sub.id : null}
                                  canDeal={can(access, "deals.forgive")}
                                  // Nobody decides about their own profile, except a Global admin
                                  canSetStatus={(access.global || pro.user_id !== user.id) && canIn(access, "pros.status", { id: pro.category_id, tier: tierOf(pro.category_id) })}
                                  canVerify={(access.global || pro.user_id !== user.id) && can(access, "payments.verify")}
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                <Pager
                  page={proPage}
                  pages={proPages}
                  href={(n) => `/admin?tab=professionals&pro-filter=${proFilter}&page=${n}`}
                  labels={{ previous: "Προηγούμενα", next: "Επόμενα", status: `Σελίδα ${proPage} από ${proPages}`, nav: "Σελίδες επαγγελματιών" }}
                />
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════
              TAB: REPORTS
          ══════════════════════════════════════════════════ */}
          {tab === "reports" && (
            <ReportsTab reports={reports} />
          )}

          {tab === "danger" && <DangerTab categoryNames={Object.fromEntries(everyCategory.map((c) => [c.id, c.name_el]))} />}

          {/* ══════════════════════════════════════════════════
              TAB: ANNOUNCEMENTS
          ══════════════════════════════════════════════════ */}
          {tab === "announcements" && (
            <AnnouncementsTab announcements={announcements} />
          )}

          {/* ══════════════════════════════════════════════════
              TAB: SETTINGS
          ══════════════════════════════════════════════════ */}
          {tab === "appearance" && (
            <AppearanceTab
              saved={(await getThemeColors()) ?? DEFAULT_COLORS}
              graphics={await getGraphics()}
              today={seasonOn(new Date())}
              sampleSlug={sampleSlug}
            />
          )}

          {/* The right to change categories everywhere also covers the areas: the database checks it */}
          {tab === "categories" && canEverywhere(access, "categories.edit") && <MissingPlaces wanted={missingPlaces} added={addedPlaces} />}
          {tab === "categories" && (
            <>
            {demand && <DemandList {...demand} names={Object.fromEntries(everyCategory.map((c) => [c.id, c.name_el]))} />}
            <CategoriesTab rows={everyCategory.filter((c) => canIn(access, "categories.edit", c))} canAdd={canEverywhere(access, "categories.edit")} canMoveTier={access.global} counts={prosPerCategory} requests={categoryRequests} missing={missingServices} />
            </>
          )}

          {tab === "prices" && (plans
            ? <PricesTab plans={plans} tiers={TIER_ORDER.filter((tier) => canIn(access, "prices.edit", { id: "", tier }))} />
            : <p role="alert">Οι τιμές δεν φορτώθηκαν. Άνοιξε ξανά τη σελίδα.</p>
          )}

          {tab === "deals" && (deals
            ? <DealsTab home={deals} member={member} asked={!!memberId && !member} query={dealsQuery} found={found} canGive={can(access, "deals.give")} categories={categories} now={new Date().getTime()} />
            : <p role="alert">Οι συμφωνίες δεν φορτώθηκαν. Άνοιξε ξανά τη σελίδα.</p>
          )}

          {tab === "settings" && (
            <>
              <TriagePanel
                enabled={isEnabled(settings.find((s) => s.key === TRIAGE_SETTING_KEY)?.value)}
                model={connectedModel()?.name ?? null}
                usage={triageUsage}
              />
              {/* The switch above is not repeated as raw JSON */}
              <SettingsTab settings={settings.filter((s) => s.key !== TRIAGE_SETTING_KEY)} />
            </>
          )}

          {tab === "inbox" && (
            <InboxTab rows={inboxRows} counts={inboxCounts} total={inboxTotal} box={box} page={inboxPage} open={openMessage}
              entries={inboxEntries} others={otherMessages} me={user.id} canReply={can(access, "inbox.reply")} />
          )}

          {tab === "coverage" && <CoverageTab data={coverage} choice={cover} categoryNames={Object.fromEntries(everyCategory.map((c) => [c.id, c.name_el]))} />}
          {tab === "stats" && (
            <StatsTab data={statistics} choice={statsAsked} coverage={(openTabs(access) as string[]).includes("coverage")}
              categoryNames={Object.fromEntries(everyCategory.map((c) => [c.id, c.name_el]))} />
          )}

          {tab === "staff" && (staff
            ? <StaffTab data={staff} categories={everyCategory} me={user.id} />
            : <p role="alert">Δεν διαβάστηκε το προσωπικό. Άνοιξε ξανά τη σελίδα.</p>)}

          {tab === "history" && <HistoryTab rows={history} area={area} page={historyPage} categoryNames={Object.fromEntries(everyCategory.map((c) => [c.id, c.name_el]))} />}

        </div>
      </div>
    </div>
  );
}
