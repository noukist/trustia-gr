// =============================================================
// app/robots.ts
// =============================================================
// Generates /robots.txt for search engine crawlers.
// Allows all public pages, blocks admin/auth/dashboard routes.
// Points crawlers to the sitemap for efficient indexing.
// =============================================================

import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          // Auth routes (password reset, callback, etc.)
          "/auth/",
          "/en/auth/",
          // Private dashboards
          "/dashboard",
          "/en/dashboard",
          // Admin panel
          "/admin",
          "/en/admin",
          // Profile management
          "/profile",
          "/en/profile",
          // Customer bookings (private)
          "/my-bookings",
          "/en/my-bookings",
          "/bookings/",
          "/en/bookings/",
          // The link that stops the "notify me" emails
          "/stop/",
          "/en/stop/",
          // Internal API routes
          "/api/",
        ],
      },
    ],
    sitemap: "https://trustia.gr/sitemap.xml",
    host:    "https://trustia.gr",
  };
}
