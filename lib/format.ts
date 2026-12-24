// =============================================================
// lib/format.ts
// =============================================================
// How a price, a date, a distance or a number of things is written.
// Greek and English differ in more than the words: "2,75 €" and
// "€2.75", "4,8" and "4.8", "1 κριτική" and "2 κριτικές".
//
//   const f = useFormat();            // in a component
//   const f = formatter(en);          // in an async page
//   const f = formatter(false);       // in the admin, which is only Greek
//
//   f.price(2.75)   2,75 €
//   f.long(date)    24 Δεκεμβρίου 2026
//
// Every date is the date in Greece, wherever the server or the visitor is.
// The emails have their own copy of the rules they need, in
// supabase/functions/send-notification-emails/template.ts, because that
// function is sent to Supabase without the rest of the code.
// Numbers for machines (JSON-LD, addresses) must not pass through here.
// =============================================================

import { useMemo } from "react";
import { useLocale } from "next-intl";

/** The word for one and the word for many */
export type OneMany = readonly [one: string, many: string];

/** "2026-12-24" is a day, not midnight in London. Noon is the same day in Greece too */
const toDate = (value: string | Date): Date =>
  new Date(typeof value === "string" && value.length === 10 ? `${value}T12:00:00Z` : value);

function make(en: boolean) {
  const lang = en ? "en-GB" : "el-GR";
  const say  = (el: string, english: string) => (en ? english : el);
  const date = (value: string | Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(lang, { timeZone: "Europe/Athens", ...options }).format(toDate(value));
  const number = (value: number, digits = 0) =>
    value.toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  /** 1 κριτική, 2 κριτικές */
  const count = (n: number, el: OneMany, english: OneMany) =>
    `${number(n)} ${(en ? english : el)[n === 1 ? 0 : 1]}`;
  /** 14:05, on a 24 hour clock */
  const time = (value: string | Date) => date(value, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  /** 24/12/2026 */
  const short = (value: string | Date) => date(value, { day: "numeric", month: "numeric", year: "numeric" });

  return {
    count, time, short,

    /** 12 €, 2,75 €. The cents appear only when there are any */
    price: (amount: number | string): string => {
      const value  = Math.round(Number(amount) * 100) / 100;
      const digits = Number.isInteger(value) ? 0 : 2;
      return value.toLocaleString(lang, { style: "currency", currency: "EUR", minimumFractionDigits: digits, maximumFractionDigits: digits });
    },

    /** 4,8 */
    rating: (value: number | string): string => number(Number(value), 1),

    /** 3 χλμ. */
    distance: (km: number): string =>
      km < 1 ? say("κάτω από 1 χλμ.", "under 1 km") : `${number(km)} ${say("χλμ.", "km")}`,

    /** 45 λεπτά, 1 ώρα, 1 ώρα 30 λεπτά */
    duration: (minutes: number): string => {
      const hours = Math.floor(minutes / 60);
      return [
        hours > 0 && count(hours, ["ώρα", "ώρες"], ["hour", "hours"]),
        (minutes % 60 > 0 || hours === 0) && count(minutes % 60, ["λεπτό", "λεπτά"], ["minute", "minutes"]),
      ].filter(Boolean).join(" ");
    },

    /** 24 Δεκεμβρίου 2026 */
    long: (value: string | Date): string => date(value, { day: "numeric", month: "long", year: "numeric" }),

    /** Πέμπτη 24 Δεκεμβρίου. The year appears only when it is another one */
    weekday: (value: string | Date): string => {
      const year = (d: string | Date) => date(d, { year: "numeric" });
      return date(value, { weekday: "long", day: "numeric", month: "long", ...(year(value) === year(new Date()) ? {} : { year: "numeric" }) });
    },

    /** "Δεκέμβριο 2026", as it is written after "από": every Greek month only loses its last ς */
    since: (value: string | Date): string => {
      const month = date(value, { month: "long", year: "numeric" });
      return en ? month : month.replace("ς ", " ");
    },

    /** 24/12/2026, 14:05 */
    moment: (value: string | Date): string => `${short(value)}, ${time(value)}`,

    /** Σήμερα, χθες, πριν από 3 ημέρες. By the calendar in Greece, not by 24 hours */
    ago: (value: string | Date): string => {
      const dayNumber = (d: string | Date) =>
        Date.parse(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Athens" }).format(toDate(d))) / 86_400_000;
      const days = Math.max(0, dayNumber(new Date()) - dayNumber(value));
      if (days === 0) return say("Σήμερα", "Today");
      if (days === 1) return say("Χθες", "Yesterday");
      const months = Math.floor(days / 30);
      const years  = Math.floor(days / 365);
      const past = days < 30 ? count(days, ["ημέρα", "ημέρες"], ["day", "days"])
        : years < 1 ? count(Math.min(months, 11), ["μήνα", "μήνες"], ["month", "months"])
        : count(years, ["χρόνο", "χρόνια"], ["year", "years"]);
      return say(`Πριν από ${past}`, `${past} ago`);
    },
  };
}

export type Format = ReturnType<typeof make>;

const greek = make(false), english = make(true);
export const formatter = (en: boolean): Format => (en ? english : greek);

/** For components, in the language of the page */
export function useFormat(): Format {
  const locale = useLocale();
  return useMemo(() => formatter(locale === "en"), [locale]);
}
