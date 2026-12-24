// =============================================================
// app/robots.ts
// =============================================================
// Generates /robots.txt for search engine crawlers.
// Allows all public pages, blocks admin/auth/dashboard routes.
// Points crawlers to the sitemap for efficient indexing.
// =============================================================

import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        // The picture of shared links and the small icon live under /api/
        allow: ["/", "/api/og", "/api/icon"],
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
          "/favorites",
          "/en/favorites",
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
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
