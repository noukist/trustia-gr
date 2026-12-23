// =============================================================
// lib/say.ts
// =============================================================
// One small text in both languages, next to where it is shown:
//
//   const say = useSay();
//   <p>{say("Αποθήκευση", "Save")}</p>
//
// Greek comes first. Texts that are shared between pages, or long,
// belong in messages/el.json and messages/en.json instead.
// Works in server and client components, but not in async ones.
// =============================================================

import { useCallback } from "react";
import { useLocale } from "next-intl";

export type Say = (el: string, en: string) => string;

export function useSay(): Say {
  const en = useLocale() === "en";
  return useCallback((greek: string, english: string) => (en ? english : greek), [en]);
}
