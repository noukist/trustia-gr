// =============================================================
// lib/reminders.ts
// =============================================================
// The categories with a season: a yearly reminder for the service,
// just before it starts. The month itself is in the database:
// service_month() in migration 175. Keep the two in step.
// =============================================================

export interface Season { el: string; en: string; monthEl: string; monthEn: string }

export const SEASONS: Record<string, Season> = {
  hvac:    { el: "Service κλιματιστικού", en: "Air conditioning service", monthEl: "κάθε Απρίλιο",    monthEn: "every April" },
  heating: { el: "Service λέβητα",        en: "Heating service",          monthEl: "κάθε Σεπτέμβριο", monthEn: "every September" },
  "boiler-service": { el: "Service λέβητα", en: "Boiler service", monthEl: "κάθε Σεπτέμβριο", monthEn: "every September" },
};

/**
 * The switches of the page "My bookings". Heating and boiler service share one
 * line, "Service λέβητα": the first of the two, unless the other is the one that
 * is on. When both are on, both show, so that each can be turned off.
 */
export function reminderList(exists: (id: string) => boolean, isOn: (id: string) => boolean): string[] {
  const ids = Object.keys(SEASONS).filter(exists);
  return ids.filter((id, i) => isOn(id) || !ids.some((other, j) =>
    other !== id && SEASONS[other].el === SEASONS[id].el && (isOn(other) || j < i)));
}
