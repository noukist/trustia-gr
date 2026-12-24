// =============================================================
// lib/reminders.ts
// =============================================================
// The categories with a season: a yearly reminder for the service,
// just before it starts. The month itself is in the database:
// service_month() in migration 041. Keep the two in step.
// =============================================================

export interface Season { el: string; en: string; monthEl: string; monthEn: string }

export const SEASONS: Record<string, Season> = {
  hvac:    { el: "Service κλιματιστικού", en: "Air conditioning service", monthEl: "κάθε Απρίλιο",    monthEn: "every April" },
  heating: { el: "Service λέβητα",        en: "Heating service",          monthEl: "κάθε Σεπτέμβριο", monthEn: "every September" },
};
