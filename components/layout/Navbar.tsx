// =============================================================
// components/layout/Navbar.tsx
// =============================================================
// Sticky top navigation bar for Trustia.gr.
//
// "use client" is required because this component:
//   - Tracks scroll position to add a shadow when the user scrolls
//   - Manages the mobile drawer open/close state
//   - Reads auth state from Supabase
//   - Has the LanguageSwitcher (EL/EN toggle)
//
// Structure:
//   <header>            — sticky wrapper with scroll shadow
//     <nav>             — centered container (max-w 1200px)
//       Logo            — TRUSTIA.GR, links to /
//       Desktop Links   — hidden on mobile (lg:flex)
//       LanguageSwitcher— EL / EN pill
//       Desktop CTA     — Σύνδεση button, hidden on mobile
//       Hamburger       — visible only on mobile (lg:hidden)
//   Backdrop            — dark overlay behind the open drawer
//   Drawer              — slides in from the right on mobile
// =============================================================

"use client";

import { useDialogFocus } from "@/hooks/useDialogFocus";
import React, { useState, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { LANGUAGE_COOKIE } from "@/i18n/routing";
import { Link, useRouter, usePathname } from "@/i18n/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Menu, X, LogIn, LayoutDashboard, LogOut, ChevronDown, User as UserIcon, Shield, CalendarDays, Heart } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import Logo              from "@/components/ui/Logo";
import Button            from "@/components/ui/Button";
import { ThemeButton } from "@/components/ui/ThemeSwitch";
import { withSession }   from "@/lib/supabase/on-demand";
import { useSay }        from "@/lib/say";
import { loadDraft }     from "@/lib/registration-draft";
import { AVATAR_COLORS } from "@/lib/theme";

// Only people who are signed in need the bell and the sign-out, so both load
// with them. See lib/supabase/on-demand.ts.
// A file that does not arrive must not take the page with it: the menu is
// outside every error page, so here the bell is simply left out.
// "loading" is not decoration: without it next/dynamic adds no Suspense boundary, and
// React then holds back every change on the page, typed text too, until this arrives
const NotificationBell = dynamic(() => import("@/components/ui/NotificationBell").catch(() => ({ default: () => null })), { loading: () => null });

/** Signing out. On a shared computer it matters to know when it did not work. */
function useLeave() {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  async function leave() {
    setState("busy");
    try {
      const { signOut } = await import("@/lib/auth/helpers");
      const { error } = await signOut();
      if (error) throw error;
      window.location.href = "/";
    } catch (err) {
      console.error("[Navbar] sign-out failed:", err);
      setState("failed");
    }
  }
  return { state, leave };
}

/** Said right under the button that did not work */
function LeaveFailed() {
  const say = useSay();
  return (
    <p role="alert" style={{ margin: "0.375rem 0.625rem", fontSize: "0.8125rem", color: "var(--color-danger-text)" }}>
      {say("Δεν έγινε αποσύνδεση. Έλεγξε τη σύνδεσή σου και δοκίμασε ξανά.", "You are still signed in. Check your connection and try again.")}
    </p>
  );
}

// ---------------------------------------------------------------
// Component
// ---------------------------------------------------------------
export default function Navbar() {
  const t = useTranslations("nav");

  // Whether the mobile drawer is open
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  useDialogFocus(drawerRef, drawerOpen);
  // Whether the user has scrolled down (used to add shadow / border)
  const [scrolled, setScrolled] = useState(false);
  // Authenticated Supabase user (null = logged out)
  const [user, setUser] = useState<User | null>(null);
  // Whether the logged-in user has a professionals row
  const [isPro, setIsPro] = useState(false);
  // Whether the logged-in user has the admin role
  const [isAdmin, setIsAdmin] = useState(false);

  // Navigation links — translated
  const NAV_LINKS = [
    { href: "/services",      label: t("services") },
    { href: "/professionals", label: t("forProfessionals") },
    { href: "/how-it-works",  label: t("howItWorks") },
  ];

  // Listen for scroll to apply the sticky shadow effect
  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 6);
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Prevent body scroll when drawer is open
  useEffect(() => {
    document.body.style.overflow = drawerOpen ? "hidden" : "";
    // Escape closes the menu, as it does every other window
    const onKey = (e: KeyboardEvent) => { if (drawerOpen && e.key === "Escape") setDrawerOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = ""; document.removeEventListener("keydown", onKey); };
  }, [drawerOpen]);

  // Answers of a registration older than a day are deleted, whatever page is opened
  useEffect(() => { loadDraft(); }, []);

  // ── Auth state ─────────────────────────────────────────────
  useEffect(() => withSession((supabase) => {
    async function checkRoles(userId: string) {
      // Check if the user has a professional profile
      const { data: proData } = await supabase
        .from("professionals")
        .select("id")
        .eq("user_id", userId)
        .maybeSingle();
      setIsPro(!!proData);

      // Members of any staff group get the link to the admin panel, which
      // shows each of them only their own pages
      const { data: roleData } = await supabase
        .from("user_roles")
        .select("role_id")
        .eq("user_id", userId)
        .limit(1);
      setIsAdmin(!!roleData?.length);
    }

    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user ?? null);
      if (data.user) checkRoles(data.user.id);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setUser(session?.user ?? null);
        if (session?.user) checkRoles(session.user.id);
        else { setIsPro(false); setIsAdmin(false); }
      },
    );

    return () => subscription.unsubscribe();
  }), []);

  // Emails and notifications are written in customers.language. Nothing used to
  // set it, so everybody got Greek: now it follows the language of the site.
  const locale = useLocale();
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    return withSession((supabase) => {
      void supabase.from("customers").update({ language: locale }).eq("user_id", userId).neq("language", locale)
        .then(({ error }) => { if (error) console.error("[navbar] language not saved:", error.message); });
      return () => {};
    });
  }, [userId, locale]);

  const closeDrawer = () => setDrawerOpen(false);

  return (
    <>
      {/* ── Sticky header ── */}
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 50,
          backgroundColor: "var(--color-bg-elevated)",
          borderBottom: `1px solid ${scrolled ? "var(--color-border)" : "transparent"}`,
          boxShadow: scrolled ? "0 2px 16px rgba(0,0,0,0.07)" : "none",
          transition: "border-color 0.2s ease, box-shadow 0.2s ease",
        }}
      >
        {/* Max-width container */}
        <div
          style={{
            maxWidth: "1248px", // 1200 plus the padding: lines up with the page content
            margin: "0 auto",
            padding: "0 1.5rem",
            height: "64px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "1.5rem",
          }}
        >
          {/* ── Logo ── */}
          <div style={{ flexShrink: 0 }}>
            <Logo size="md" linkToHome />
          </div>

          {/* ── Desktop nav links (hidden on mobile) ── */}
          <nav
            aria-label={t("mainNav")}
            className="hidden lg:flex"
            style={{ alignItems: "center", gap: "2rem", flex: 1 }}
          >
            {NAV_LINKS.map(({ href, label }) => (
              <NavLink key={href} href={href}>
                {label}
              </NavLink>
            ))}
          </nav>

          {/* ── Desktop right group: Language switcher + bell + CTA ── */}
          <div
            className="hidden lg:flex"
            style={{ alignItems: "center", gap: "0.75rem", flexShrink: 0 }}
          >
            <ThemeButton />
            <LanguageSwitcher />
            {user && <NotificationBell user={user} />}
            {user ? (
              <UserMenu user={user} isPro={isPro} isAdmin={isAdmin} t={t} />
            ) : (
              <Button variant="outline" size="sm" href="/login" icon={LogIn}>
                {t("login")}
              </Button>
            )}
          </div>

          {/* ── Mobile: bell + hamburger button (hidden on desktop) ── */}
          <div className="flex lg:hidden" style={{ alignItems: "center", gap: "0.25rem", flexShrink: 0 }}>
          {user && <NotificationBell user={user} />}
          <button
            aria-label={drawerOpen ? t("closeMenu") : t("openMenu")}
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen((v) => !v)}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              padding: "0.375rem",
              color: "var(--color-text)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: "8px",
              flexShrink: 0,
            }}
          >
            {drawerOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
          </div>
        </div>
      </header>

      {/* ── Mobile backdrop ── */}
      <div
        aria-hidden="true"
        onClick={closeDrawer}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 58,
          backgroundColor: "rgba(0, 0, 0, 0.35)",
          opacity: drawerOpen ? 1 : 0,
          pointerEvents: drawerOpen ? "auto" : "none",
          transition: "opacity 0.25s ease",
        }}
      />

      {/* ── Mobile slide-out drawer ── */}
      <div
        ref={drawerRef}
        inert={!drawerOpen} // closed, it is only moved off the screen: without this, Tab still walked through its links
        role="dialog"
        aria-modal="true"
        aria-label={t("navMenu")}
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          zIndex: 59, // above the header, which hid the first link when an announcement pushed it down
          width: "min(320px, 85vw)",
          backgroundColor: "var(--color-bg-elevated)",
          boxShadow: drawerOpen ? "-4px 0 32px rgba(0, 0, 0, 0.12)" : "none" /* closed, it still showed along the edge of the page */,
          display: "flex",
          flexDirection: "column",
          transform: drawerOpen ? "translateX(0)" : "translateX(100%)",
          transition: "transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
        }}
      >
        {/* Drawer header: logo + close button */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "1rem 1.25rem",
            borderBottom: "1px solid var(--color-border)",
          }}
        >
          <Logo size="sm" linkToHome onClick={closeDrawer} />
          <button
            aria-label={t("closeMenu")}
            onClick={closeDrawer}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: "var(--color-text-muted)",
              padding: "0.25rem",
              display: "flex",
              alignItems: "center",
              borderRadius: "6px",
            }}
          >
            <X size={22} />
          </button>
        </div>

        {/* Drawer nav links */}
        <nav
          aria-label={t("navMenu")}
          style={{ flex: 1, overflowY: "auto", padding: "0.5rem 0" }}
        >
          {NAV_LINKS.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              onClick={closeDrawer}
              style={{
                display: "block",
                padding: "0.9rem 1.25rem",
                color: "var(--color-text)",
                textDecoration: "none",
                fontSize: "1rem",
                fontWeight: 500,
                borderBottom: "1px solid var(--color-bg-light)",
                transition: "background-color 0.15s",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "var(--color-primary-bg)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = "transparent";
              }}
            >
              {label}
            </Link>
          ))}

          {/* Language switcher in drawer */}
          <div style={{ padding: "0.9rem 1.25rem", borderBottom: "1px solid var(--color-bg-light)" }}>
            <LanguageSwitcher />
          </div>
          {/* One row: turns the page to the other of light and dark */}
          <div style={{ padding: "0.5rem 0.625rem" }}>
            <ThemeButton withLabel />
          </div>
        </nav>

        {/* Drawer footer: auth-aware CTA */}
        <div
          style={{
            padding: "1.25rem",
            borderTop: "1px solid var(--color-border)",
          }}
        >
          {user ? (
            <DrawerUserFooter user={user} isPro={isPro} isAdmin={isAdmin} onClose={closeDrawer} t={t} />
          ) : (
            <Button
              variant="outline"
              size="md"
              href="/login"
              icon={LogIn}
              fullWidth
              onClick={closeDrawer as React.MouseEventHandler<HTMLButtonElement>}
            >
              {t("login")}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------

// ── Language switcher ─────────────────────────────────────────
function LanguageSwitcher() {
  const locale   = useLocale();
  const router   = useRouter();
  const pathname = usePathname();

  // <html lang> is written by the server and stays when only the page changes.
  // Without this a screen reader reads the Greek page with English sounds.
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);

  const switchTo = (newLocale: string) => {
    // Remembered for a year. Before the page is asked for, so that proxy.ts agrees
    document.cookie = `${LANGUAGE_COOKIE}=${newLocale}; path=/; max-age=31536000; samesite=lax`;
    // Keep the search: category, place and filters live in the query string
    router.push(pathname + window.location.search, { locale: newLocale });
  };

  return (
    <div
      style={{
        display:         "flex",
        width:           "fit-content",
        alignItems:      "center",
        border:          "1.5px solid var(--color-border)",
        borderRadius:    "999px",
        overflow:        "hidden",
        fontSize:        "0.8125rem",
        fontWeight:      600,
      }}
    >
      {(["el", "en"] as const).map((loc) => (
        <button
          key={loc}
          type="button"
          onClick={() => switchTo(loc)}
          disabled={locale === loc}
          style={{
            padding:         "0.25rem 0.625rem",
            border:          "none",
            cursor:          locale === loc ? "default" : "pointer",
            fontFamily:      "inherit",
            fontSize:        "inherit",
            fontWeight:      "inherit",
            backgroundColor: locale === loc ? "var(--color-primary-fill)" : "transparent",
            color:           locale === loc ? "#fff" : "var(--color-text-muted)",
            transition:      "background-color 0.15s, color 0.15s",
          }}
          // Starts with the letters on the button, for people who speak to their device ("press EN")
          aria-label={loc === "el" ? "EL, Ελληνικά" : "EN, English"}
          lang={loc}
          aria-pressed={locale === loc}
        >
          {loc.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

// ── Helpers ──────────────────────────────────────────────────

/** Derive two-letter initials from a Supabase User */
function getInitials(u: User): string {
  const name: string =
    (u.user_metadata?.full_name as string | undefined) ||
    (u.user_metadata?.name    as string | undefined) ||
    u.email ||
    "?";
  const parts = name.trim().split(/\s+/);
  return parts.length >= 2
    ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    : name.slice(0, 2).toUpperCase();
}

/** Derive display name for the dropdown header */
function getDisplayName(u: User): string {
  return (
    (u.user_metadata?.full_name as string | undefined) ||
    (u.user_metadata?.name    as string | undefined) ||
    u.email ||
    "Χρήστης"
  );
}

// ── Avatar circle (image or initials fallback) ────────────────
function AvatarCircle({ user, size = 34 }: { user: User; size?: number }) {
  const avatarUrl = user.user_metadata?.avatar_url as string | undefined;
  const initials  = getInitials(user);

  if (avatarUrl) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={avatarUrl}
        alt={getDisplayName(user)}
        referrerPolicy="no-referrer"
        style={{
          width:        size,
          height:       size,
          borderRadius: "50%",
          objectFit:    "cover",
          border:       "2px solid var(--color-primary)",
          display:      "block",
          flexShrink:   0,
        }}
      />
    );
  }

  const palette = AVATAR_COLORS;
  const idx     = (initials.charCodeAt(0) + (initials.charCodeAt(1) || 0)) % palette.length;

  return (
    <div
      aria-label={initials}
      style={{
        width:           size,
        height:          size,
        borderRadius:    "50%",
        backgroundColor: palette[idx],
        display:         "flex",
        alignItems:      "center",
        justifyContent:  "center",
        color:           "#fff",
        fontSize:        size * 0.38,
        fontWeight:      800,
        userSelect:      "none",
        flexShrink:      0,
        border:          "2px solid var(--color-primary)",
      }}
    >
      {initials}
    </div>
  );
}

// ── Desktop user menu (avatar + dropdown) ─────────────────────
function UserMenu({ user, isPro, isAdmin, t }: { user: User; isPro: boolean; isAdmin: boolean; t: ReturnType<typeof useTranslations<"nav">> }) {
  const [open, setOpen]         = useState(false);
  const containerRef            = useRef<HTMLDivElement>(null);
  const displayName             = getDisplayName(user);

  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open]);

  const { state: leaving, leave } = useLeave(); // the menu stays open: the page changes when it is done

  return (
    <div ref={containerRef} style={{ position: "relative" }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="true"
        aria-expanded={open}
        style={{
          display:         "flex",
          alignItems:      "center",
          gap:             "0.375rem",
          background:      "none",
          border:          "none",
          cursor:          "pointer",
          padding:         "0.25rem 0.375rem",
          borderRadius:    "99px",
          transition:      "background-color 0.15s",
          backgroundColor: open ? "var(--color-primary-bg)" : "transparent",
        }}
      >
        <AvatarCircle user={user} size={34} />
        <ChevronDown
          size={14}
          style={{
            color:     "var(--color-text-muted)",
            transition:"transform 0.2s",
            transform: open ? "rotate(180deg)" : "rotate(0deg)",
          }}
        />
      </button>

      {open && (
        <div
          role="menu"
          style={{
            position:        "absolute",
            top:             "calc(100% + 8px)",
            right:           0,
            minWidth:        "220px",
            backgroundColor: "var(--color-bg-elevated)",
            border:          "1.5px solid var(--color-border)",
            borderRadius:    "14px",
            boxShadow:       "0 8px 32px rgba(0,0,0,0.12)",
            overflow:        "hidden",
            zIndex:          200,
          }}
        >
          {/* User info header */}
          <div
            style={{
              padding:      "0.875rem 1rem",
              borderBottom: "1px solid var(--color-border)",
              display:      "flex",
              alignItems:   "center",
              gap:          "0.625rem",
            }}
          >
            <AvatarCircle user={user} size={32} />
            <div style={{ minWidth: 0 }}>
              <p style={{ fontWeight: 700, fontSize: "0.875rem", color: "var(--color-text)", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {displayName}
              </p>
              <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {user.email}
              </p>
            </div>
          </div>

          {/* Menu items */}
          <div style={{ padding: "0.375rem" }}>
            {/* Admin panel — only visible to staff */}
            {isAdmin && (
              <DropdownItem
                href="/admin"
                icon={<Shield size={15} />}
                label={t("adminPanel")}
                onClick={() => setOpen(false)}
              />
            )}
            {isPro ? (
              <DropdownItem
                href="/dashboard"
                icon={<LayoutDashboard size={15} />}
                label={t("dashboard")}
                onClick={() => setOpen(false)}
              />
            ) : (
              <DropdownItem
                href="/profile"
                icon={<UserIcon size={15} />}
                label={t("myProfile")}
                onClick={() => setOpen(false)}
              />
            )}
            {/* My Bookings — visible to all logged-in users (customers AND professionals) */}
            <DropdownItem
              href="/my-bookings"
              icon={<CalendarDays size={15} />}
              label={t("myBookings")}
              onClick={() => setOpen(false)}
            />
            {/* Favorites — only relevant for customers (pros have no favorites) */}
            {!isPro && (
              <DropdownItem
                href="/favorites"
                icon={<Heart size={15} />}
                label={t("favorites")}
                onClick={() => setOpen(false)}
              />
            )}
            <div style={{ height: "1px", backgroundColor: "var(--color-border)", margin: "0.375rem 0" }} />
            <button
              type="button"
              role="menuitem"
              onClick={() => void leave()}
              disabled={leaving === "busy"}
              style={{
                display:         "flex",
                alignItems:      "center",
                gap:             "0.625rem",
                width:           "100%",
                padding:         "0.5rem 0.75rem",
                border:          "none",
                borderRadius:    "8px",
                background:      "none",
                cursor:          "pointer",
                fontSize:        "0.875rem",
                fontFamily:      "inherit",
                color:           "var(--color-danger-text)",
                fontWeight:      500,
                textAlign:       "left",
                transition:      "background-color 0.12s",
              }}
              onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = "var(--color-danger-bg)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = "transparent"; }}
            >
              <LogOut size={15} />
              {t("logout")}
            </button>
            {leaving === "failed" && <LeaveFailed />}
          </div>
        </div>
      )}
    </div>
  );
}

/** Single item inside the dropdown */
function DropdownItem({
  href,
  icon,
  label,
  onClick,
}: {
  href:    string;
  icon:    React.ReactNode;
  label:   string;
  onClick: () => void;
}) {
  return (
    <Link
      href={href}
      role="menuitem"
      onClick={onClick}
      style={{
        display:        "flex",
        alignItems:     "center",
        gap:            "0.625rem",
        padding:        "0.5rem 0.75rem",
        borderRadius:   "8px",
        color:          "var(--color-text)",
        textDecoration: "none",
        fontSize:       "0.875rem",
        fontWeight:     500,
        transition:     "background-color 0.12s",
      }}
      onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = "var(--color-primary-bg)"; }}
      onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = "transparent"; }}
    >
      <span style={{ color: "var(--color-primary-text)", display: "flex" }}>{icon}</span>
      {label}
    </Link>
  );
}

// ── Mobile drawer: logged-in footer ───────────────────────────
function DrawerUserFooter({
  user,
  isPro,
  isAdmin,
  onClose,
  t,
}: {
  user: User;
  isPro: boolean;
  isAdmin: boolean;
  onClose: () => void;
  t: ReturnType<typeof useTranslations<"nav">>;
}) {
  const displayName = getDisplayName(user);

  const { state: leaving, leave } = useLeave(); // the menu stays open: the page changes when it is done

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.625rem" }}>
      <div
        style={{
          display:         "flex",
          alignItems:      "center",
          gap:             "0.625rem",
          padding:         "0.625rem 0.75rem",
          backgroundColor: "var(--color-bg-light)",
          borderRadius:    "10px",
        }}
      >
        <AvatarCircle user={user} size={36} />
        <div style={{ minWidth: 0 }}>
          <p style={{ fontWeight: 700, fontSize: "0.875rem", color: "var(--color-text)", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {displayName}
          </p>
          <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {user.email}
          </p>
        </div>
      </div>

      {/* Admin shortcut — shown above the main action */}
      {isAdmin && (
        <Link
          href="/admin"
          onClick={onClose}
          style={{
            display:         "flex",
            alignItems:      "center",
            gap:             "0.5rem",
            padding:         "0.625rem 0.75rem",
            backgroundColor: "color-mix(in srgb, var(--color-accent) 12%, transparent)",
            border:          "1.5px solid color-mix(in srgb, var(--color-accent) 30%, transparent)",
            color:           "var(--color-accent-text)",
            borderRadius:    "10px",
            fontWeight:      600,
            fontSize:        "0.875rem",
            textDecoration:  "none",
          }}
        >
          <Shield size={15} />
          {t("adminPanel")}
        </Link>
      )}

      <Link
        href={isPro ? "/dashboard" : "/profile"}
        onClick={onClose}
        style={{
          display:         "flex",
          alignItems:      "center",
          gap:             "0.5rem",
          padding:         "0.75rem",
          backgroundColor: "var(--color-primary-fill)",
          color:           "#fff",
          borderRadius:    "10px",
          fontWeight:      700,
          fontSize:        "0.9375rem",
          textDecoration:  "none",
        }}
      >
        {isPro ? <LayoutDashboard size={17} /> : <UserIcon size={17} />}
        {isPro ? t("dashboard") : t("myProfile")}
      </Link>

      {/* My Bookings — all logged-in users */}
      <Link
        href="/my-bookings"
        onClick={onClose}
        style={{
          display:         "flex",
          alignItems:      "center",
          gap:             "0.5rem",
          padding:         "0.625rem 0.75rem",
          backgroundColor: "var(--color-bg-light)",
          color:           "var(--color-text)",
          borderRadius:    "10px",
          fontWeight:      600,
          fontSize:        "0.875rem",
          textDecoration:  "none",
          border:          "1.5px solid var(--color-border)",
        }}
      >
        <CalendarDays size={15} style={{ color: "var(--color-primary-text)" }} />
        {t("myBookings")}
      </Link>

      {/* Favorites — only relevant for customers */}
      {!isPro && (
        <Link
          href="/favorites"
          onClick={onClose}
          style={{
            display:         "flex",
            alignItems:      "center",
            gap:             "0.5rem",
            padding:         "0.625rem 0.75rem",
            backgroundColor: "var(--color-bg-light)",
            color:           "var(--color-text)",
            borderRadius:    "10px",
            fontWeight:      600,
            fontSize:        "0.875rem",
            textDecoration:  "none",
            border:          "1.5px solid var(--color-border)",
          }}
        >
          <Heart size={15} style={{ color: "var(--color-danger-text)" }} />
          {t("favorites")}
        </Link>
      )}

      <button
        type="button"
        onClick={() => void leave()}
              disabled={leaving === "busy"}
        style={{
          display:         "flex",
          alignItems:      "center",
          justifyContent:  "center",
          gap:             "0.5rem",
          padding:         "0.625rem",
          border:          "1.5px solid var(--color-danger-border)",
          borderRadius:    "10px",
          backgroundColor: "var(--color-danger-bg)",
          color:           "var(--color-danger-text)",
          fontSize:        "0.875rem",
          fontWeight:      600,
          cursor:          "pointer",
          fontFamily:      "inherit",
        }}
      >
        <LogOut size={15} />
        {t("logout")}
      </button>
            {leaving === "failed" && <LeaveFailed />}
    </div>
  );
}

// ── Desktop nav link with hover color change ──────────────────
function NavLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      style={{
        color: "var(--color-text-muted)",
        textDecoration: "none",
        fontSize: "0.9375rem",
        fontWeight: 500,
        whiteSpace: "nowrap",
        transition: "color 0.15s ease",
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.color = "var(--color-primary-text)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.color = "var(--color-text-muted)";
      }}
    >
      {children}
    </Link>
  );
}
