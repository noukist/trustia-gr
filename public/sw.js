// =============================================================
// public/sw.js: the part of Trustia that works while it is closed
// =============================================================
// The browser wakes it for two things only: to show a notification, and
// to open the right page when somebody taps it. It keeps no copies of
// pages, so it can never show an old version of the site.
//
// Switched on in lib/push.ts. The message is written in
// supabase/functions/send-notification-emails/push.ts.
// =============================================================

// A new version takes over at once instead of waiting for all tabs to close
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let news = {};
  try { news = event.data ? event.data.json() : {}; } catch { /* shown in its plain form below */ }
  // Always show something: a phone takes the permission back from a site
  // that receives messages silently
  event.waitUntil(self.registration.showNotification(news.title || "Trustia", {
    body:     news.body || "",
    icon:     "/brand/app-192.png",
    badge:    "/brand/badge-96.png", // the small white mark in Android's top bar
    tag:      news.tag,              // newer news about the same booking replaces the older
    renotify: Boolean(news.tag),     // and still makes a sound
    data:     { url: news.url || "/my-bookings" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin);
  if (url.origin !== self.location.origin) return; // only pages of our own
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    // The page is already open: bring it forward. Any other tab is left
    // alone, because the person may be writing something in it.
    const same = open.find((w) => new URL(w.url).pathname === url.pathname);
    return same ? same.focus() : self.clients.openWindow(url.href);
  })());
});
