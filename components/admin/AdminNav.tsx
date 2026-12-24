// =============================================================
// components/admin/AdminNav.tsx
// =============================================================
// Left sidebar + mobile bottom tabs for the admin panel.
// Same visual pattern as DashboardNav but for admin sections.
// =============================================================

"use client";

import React             from "react";
import { useRouter, usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  MapPinned,
  ChartNoAxesColumn,
  Flag,
  Inbox,
  EyeOff,
  Shapes,
  Megaphone,
  Palette,
  Settings,
  History,
  ShieldCheck,
  Tag,
  HeartHandshake,
  LogOut,
} from "lucide-react";
import { signOut } from "@/lib/auth/helpers";
import type { AdminTab } from "@/lib/access/permissions";

// ── Types ──────────────────────────────────────────────────────
interface NavItem {
  id:      AdminTab;
  labelEl: string;
  shortEl: string;
  icon:    React.ComponentType<{ size?: number }>;
}

interface AdminNavProps {
  tab:  AdminTab;
  /** The pages this person may open */
  tabs: AdminTab[];
  /** Messages nobody has taken yet */
  newMessages: number;
}

// ── Nav items ──────────────────────────────────────────────────
const NAV_ITEMS: NavItem[] = [
  { id: "overview",       labelEl: "Επισκόπηση",     shortEl: "Αρχική",   icon: LayoutDashboard },
  { id: "stats",          labelEl: "Στατιστικά",     shortEl: "Στατ.",    icon: ChartNoAxesColumn },
  { id: "inbox",          labelEl: "Εισερχόμενα",    shortEl: "Μηνύμ.",   icon: Inbox           },
  { id: "professionals",  labelEl: "Επαγγελματίες",  shortEl: "Επαγγ.",   icon: Users           },
  { id: "coverage",       labelEl: "Κάλυψη",         shortEl: "Κάλυψη",   icon: MapPinned       },
  { id: "categories",     labelEl: "Κατηγορίες",     shortEl: "Κατηγ.",   icon: Shapes          },
  { id: "prices",         labelEl: "Τιμές",          shortEl: "Τιμές",    icon: Tag             },
  { id: "deals",          labelEl: "Συμφωνίες",      shortEl: "Συμφων.",  icon: HeartHandshake  },
  { id: "reports",        labelEl: "Αναφορές",       shortEl: "Αναφορές", icon: Flag            },
  { id: "danger",         labelEl: "Κίνδυνος",       shortEl: "Κίνδυνος", icon: EyeOff          },
  { id: "announcements",  labelEl: "Ανακοινώσεις",   shortEl: "Ανακ.",    icon: Megaphone       },
  { id: "appearance",     labelEl: "Εμφάνιση",       shortEl: "Χρώματα",  icon: Palette         },
  { id: "settings",       labelEl: "Ρυθμίσεις",      shortEl: "Ρυθμ.",    icon: Settings        },
  { id: "staff",          labelEl: "Προσωπικό",      shortEl: "Ομάδες",   icon: ShieldCheck     },
  { id: "history",        labelEl: "Ιστορικό",       shortEl: "Ιστορ.",   icon: History         },
];

/** On phones: scrolls the row of pages until the open one is visible */
const showActive = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest", inline: "center" });

// ── Component ──────────────────────────────────────────────────
export default function AdminNav({ tab, tabs, newMessages }: AdminNavProps) {
  const items       = NAV_ITEMS.filter((item) => tabs.includes(item.id));
  const router      = useRouter();
  const pathname    = usePathname();

  function navigate(id: string) {
    // Only the tab: the filter or page number of the last one means nothing here
    router.push(`${pathname}?tab=${id}`);
  }

  async function handleSignOut() {
    await signOut();
    router.push("/");
    router.refresh();
  }

  // ── Sidebar item ───────────────────────────────────────────
  function SidebarItem({ item }: { item: NavItem }) {
    const active = tab === item.id;
    const Icon   = item.icon;
    return (
      <button
        type="button"
        onClick={() => navigate(item.id)}
        style={{
          display:         "flex",
          alignItems:      "center",
          gap:             "0.75rem",
          width:           "100%",
          padding:         "0.625rem 0.875rem",
          borderRadius:    "10px",
          border:          "none",
          cursor:          "pointer",
          backgroundColor: active ? "var(--color-primary-bg)" : "transparent",
          color:           active ? "var(--color-primary-text)" : "var(--color-text-muted)",
          fontWeight:      active ? 700 : 500,
          fontSize:        "0.9rem",
          fontFamily:      "inherit",
          textAlign:       "left",
          transition:      "background-color 0.12s, color 0.12s",
          position:        "relative",
        }}
      >
        {active && (
          <span
            style={{
              position:        "absolute",
              left:            0,
              top:             "20%",
              bottom:          "20%",
              width:           "3px",
              backgroundColor: "var(--color-primary-fill)",
              borderRadius:    "0 3px 3px 0",
            }}
          />
        )}
        <Icon size={17} />
        {item.labelEl}
        {item.id === "inbox" && newMessages > 0 && (
          <span aria-label={`${newMessages} νέα`} style={{ marginLeft: "auto", minWidth: "1.375rem", padding: "0.0625rem 0.375rem", borderRadius: "99px", backgroundColor: "var(--color-primary-fill)", color: "#fff", fontSize: "0.75rem", fontWeight: 700, textAlign: "center" }}>
            {newMessages}
          </span>
        )}
      </button>
    );
  }

  return (
    <>
      {/* ══════════════════════════════════════════════════════
          DESKTOP SIDEBAR
      ══════════════════════════════════════════════════════ */}
      <aside
        className="hidden md:flex"
        style={{
          width:           "220px",
          flexShrink:      0,
          flexDirection:   "column",
          position:        "sticky",
          top:             "64px",
          height:          "calc(100vh - 64px)",
          overflowY:       "auto",
          backgroundColor: "var(--color-bg-elevated)",
          borderRight:     "1px solid var(--color-border)",
          padding:         "1.25rem 0.75rem",
          gap:             "0.25rem",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding:      "0 0.25rem 1rem",
            borderBottom: "1px solid var(--color-border)",
            marginBottom: "0.75rem",
          }}
        >
          <p
            style={{
              margin:     0,
              fontWeight: 800,
              fontSize:   "0.8rem",
              color:      "var(--color-text-muted)",
              textTransform: "uppercase",
              letterSpacing: "0.08em",
            }}
          >
            Admin Panel
          </p>
        </div>

        {/* Nav items */}
        <nav style={{ display: "flex", flexDirection: "column", gap: "0.125rem", flex: 1 }}>
          {items.map((item) => (
            <SidebarItem key={item.id} item={item} />
          ))}
        </nav>

        {/* Sign out */}
        <div style={{ borderTop: "1px solid var(--color-border)", paddingTop: "0.75rem", marginTop: "0.75rem" }}>
          <button
            type="button"
            onClick={handleSignOut}
            style={{
              display:         "flex",
              alignItems:      "center",
              gap:             "0.75rem",
              padding:         "0.625rem 0.875rem",
              borderRadius:    "10px",
              border:          "none",
              cursor:          "pointer",
              backgroundColor: "transparent",
              color:           "var(--color-text-muted)",
              fontSize:        "0.875rem",
              fontWeight:      500,
              fontFamily:      "inherit",
              textAlign:       "left",
              width:           "100%",
            }}
          >
            <LogOut size={16} />
            Αποσύνδεση
          </button>
        </div>
      </aside>

      {/* ══════════════════════════════════════════════════════
          MOBILE BOTTOM TABS
      ══════════════════════════════════════════════════════ */}
      <nav
        className="flex md:hidden" // display must stay a class: inline it would beat md:hidden
        style={{
          position:        "fixed",
          bottom:          0,
          left:            0,
          right:           0,
          zIndex:          100,
          backgroundColor: "var(--color-bg-elevated)",
          borderTop:       "1px solid var(--color-border)",
          alignItems:      "stretch",
          height:          "58px",
          overflowX:       "auto", // all the pages: they scroll sideways instead of shrinking
        }}
      >
        {items.map((item) => {
          const active = tab === item.id;
          const Icon   = item.icon;
          return (
            <button
              key={item.id}
              ref={active ? showActive : undefined}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => navigate(item.id)}
              style={{
                flex:            "1 0 72px",
                display:         "flex",
                flexDirection:   "column",
                alignItems:      "center",
                justifyContent:  "center",
                gap:             "0.2rem",
                border:          "none",
                cursor:          "pointer",
                backgroundColor: "transparent",
                color:           active ? "var(--color-primary-text)" : "var(--color-text-muted)",
                fontFamily:      "inherit",
                padding:         "0.25rem",
                transition:      "color 0.12s",
              }}
            >
              <Icon size={20} />
              <span style={{ fontSize: "0.75rem", fontWeight: active ? 700 : 400, lineHeight: 1 }}>
                {item.shortEl}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
