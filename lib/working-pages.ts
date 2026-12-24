// =============================================================
// lib/working-pages.ts
// =============================================================
// The pages where somebody is in the middle of something: signing in,
// registering, the dashboard, the admin panel. They get the one-line footer
// (components/layout/FooterByPage.tsx) in place of the full one.
//
// Kept apart from the component so that it can be read without a browser.
// =============================================================

/** Each entry also covers what lies under it: "/register" covers "/register/professional" */
const WORKING_PAGES = ["/login", "/register", "/auth", "/dashboard", "/admin"];

/** `pathname` without the language prefix, as usePathname() of i18n/navigation gives it */
export function isWorkingPage(pathname: string): boolean {
  return WORKING_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`));
}
