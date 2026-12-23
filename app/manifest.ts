// =============================================================
// app/manifest.ts: Trustia as an icon on the phone
// =============================================================
// Next.js serves it at /manifest.webmanifest and links it on every page.
// On an iPhone this is what makes notifications possible: they work only
// for a site opened from its icon (iOS 16.4 or later, display standalone).
//
// Do not change `id`: phones would treat it as a different app.
// =============================================================

import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id:               "/",
    name:             "Trustia.gr",
    short_name:       "Trustia",
    description:      "Βρες τον σωστό ειδικό. Κρίνε τον εσύ.",
    lang:             "el",
    start_url:        "/",
    scope:            "/",
    display:          "standalone",
    background_color: "#ffffff",
    theme_color:      "#ffffff", // the colour of the bar at the top of our pages
    icons: [
      { src: "/brand/app-192.png",      sizes: "192x192", type: "image/png" },
      { src: "/brand/app-512.png",      sizes: "512x512", type: "image/png" },
      // Android cuts this one into its own shape, so the house has more room around it
      { src: "/brand/app-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
