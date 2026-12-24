// tests/unit/dates.spec.ts
// Dates and hours, always as in Greece (lib/format.ts, lib/open-today.ts, lib/bookings.ts, lib/slots.ts)
// Greece: winter is 2 hours ahead of UTC, summer 3. In 2027 the clocks change on 28 March and 31 October.
import { expect, test } from "@playwright/test";
import {
  arrivalEnd, arrivalOver, canReview, canSayHappened, greekTime, hasStarted, hourText, isForgotten, mayBeSeenTooLate, timeLabel,
} from "@/lib/bookings";
import { formatter } from "@/lib/format";
import { isOnVacation, nowInGreece } from "@/lib/open-today";
import { freeSlots, minToTime, timeToMin } from "@/lib/slots";
import { at, el, en, plain } from "./lib";

const greek = formatter(false), english = formatter(true);

test("today in Greece, near midnight, in winter and in summer", () => {
  expect(nowInGreece(new Date("2026-12-24T21:59:00Z"))).toEqual({ date: "2026-12-24", day: 4, time: "23:59:00" });
  expect(nowInGreece(new Date("2026-12-24T22:00:00Z"))).toEqual({ date: "2026-12-25", day: 5, time: "00:00:00" });
  expect(nowInGreece(new Date("2026-07-04T21:00:00Z"))).toEqual({ date: "2026-07-05", day: 0, time: "00:00:00" });
  expect(nowInGreece(new Date("2026-12-31T22:30:00Z")).date).toBe("2027-01-01");
});

test("a date in words", () => {
  expect(greek.long("2026-12-24")).toBe("24 Δεκεμβρίου 2026");
  expect(english.long("2026-12-24")).toBe("24 December 2026");
  expect(greek.long("2026-12-24T22:30:00Z")).toBe("25 Δεκεμβρίου 2026"); // already tomorrow in Greece
  expect(greek.moment("2026-07-04T09:05:00Z")).toBe("4/7/2026, 12:05");
  expect(greek.since("2026-12-24")).toBe("Δεκέμβριο 2026");
  expect(greek.since("2027-03-01")).toBe("Μάρτιο 2027");
  at("2026-12-24T10:00:00Z", () => {
    expect(greek.weekday("2026-12-24")).toBe("Πέμπτη 24 Δεκεμβρίου");
    expect(greek.weekday("2027-01-12")).toContain("2027");
  });
});

test("how long ago, by the calendar in Greece", () => {
  at("2026-12-24T10:00:00Z", () => {
    const cases: [string, string, string][] = [
      ["2026-12-24", "Σήμερα", "Today"], ["2026-12-23T21:30:00Z", "Χθες", "Yesterday"], ["2026-12-23T22:30:00Z", "Σήμερα", "Today"],
      ["2026-12-21", "Πριν από 3 ημέρες", "3 days ago"], ["2026-11-24", "Πριν από 1 μήνα", "1 month ago"],
      ["2025-12-27", "Πριν από 11 μήνες", "11 months ago"], ["2025-12-24", "Πριν από 1 χρόνο", "1 year ago"], ["2027-01-05", "Σήμερα", "Today"],
    ];
    for (const [day, inGreek, inEnglish] of cases) {
      expect(greek.ago(day), day).toBe(inGreek);
      expect(english.ago(day), day).toBe(inEnglish);
    }
  });
});

test("one and many: hours, minutes, distance", () => {
  expect(greek.duration(45)).toBe("45 λεπτά");
  expect(greek.duration(60)).toBe("1 ώρα");
  expect(greek.duration(61)).toBe("1 ώρα 1 λεπτό");
  expect(english.duration(150)).toBe("2 hours 30 minutes");
  expect(greek.duration(0)).toBe("0 λεπτά");
  expect(plain(greek.distance(0.4))).toBe("κάτω από 1 χλμ.");
  expect(greek.rating("4.75")).toBe("4,8");
});

test("holidays: the first and the last day both count", () => {
  const away = { vacation_start: "2026-12-24", vacation_end: "2026-12-27" };
  expect(["2026-12-23", "2026-12-24", "2026-12-27", "2026-12-28"].map((day) => isOnVacation(away, day))).toEqual([false, true, true, false]);
  expect(isOnVacation({ vacation_start: "2026-12-24", vacation_end: null }, "2026-12-25")).toBe(false);
});

test("a date and an hour in Greece as a real moment, every half hour around both clock changes", () => {
  expect(greekTime("2026-12-24", "10:00").toISOString()).toBe("2026-12-24T08:00:00.000Z");
  expect(greekTime("2026-07-04", "10:00:00").toISOString()).toBe("2026-07-04T07:00:00.000Z");
  for (const day of ["2027-03-27", "2027-03-28", "2027-03-29", "2027-10-30", "2027-10-31", "2027-11-01"])
    for (let m = 0; m < 24 * 60; m += 30) {
      const time = minToTime(m);
      if (day === "2027-03-28" && time >= "03:00" && time < "04:00") continue; // this hour does not exist
      expect(nowInGreece(greekTime(day, time)), `${day} ${time}`).toMatchObject({ date: day, time: `${time}:00` });
    }
});

test("has the hour come, and who may say that it was done", () => {
  at("2026-12-24T08:00:00Z", () => { // 10:00 in Greece
    expect(hasStarted("2026-12-24", "10:00:00")).toBe(true);
    expect(hasStarted("2026-12-24", "10:01:00")).toBe(false);
    expect(hasStarted("2026-12-24", null)).toBe(false);
    expect(hasStarted("2026-12-23", null)).toBe(true);
    expect(canSayHappened("2026-12-24", null)).toBe(true);
    expect(canSayHappened("2026-12-25", null)).toBe(false);
    expect(canSayHappened("2026-12-24", "11:00:00")).toBe(false);
    expect(arrivalOver({ booking_date: "2026-12-24", start_time: "09:00:00", arrival_minutes: 120 })).toBe(false);
    expect(arrivalOver({ booking_date: "2026-12-24", start_time: "08:00:00", arrival_minutes: 120 })).toBe(true);
  });
});

test("who may write a review", () => {
  at("2026-12-24T08:00:00Z", () => {
    const b = { status: "confirmed", booking_date: "2026-12-23", start_time: "10:00:00", customer_happened: null };
    expect(canReview(b)).toBe(true);
    for (const status of ["pending", "declined", "cancelled", "expired"]) expect(canReview({ ...b, status }), status).toBe(false);
    expect(canReview({ ...b, booking_date: "2026-12-25" })).toBe(false);
    expect(canReview({ ...b, booking_date: "2026-12-24", start_time: null })).toBe(false);
    expect(canReview({ ...b, booking_date: "2026-12-24", start_time: null, professional_happened: true })).toBe(true);
  });
});

test("a booking nobody answered about is forgotten after 8 days, not before", () => {
  at("2026-12-24T08:00:00Z", () => {
    expect(isForgotten({ status: "confirmed", booking_date: "2026-12-17" })).toBe(false);
    expect(isForgotten({ status: "confirmed", booking_date: "2026-12-16" })).toBe(true);
    expect(isForgotten({ status: "completed", booking_date: "2026-12-01" })).toBe(false);
  });
});

test("asked in the evening for the next morning: it may be seen too late", () => {
  const now = (date: string, time: string) => ({ date, day: 0, time });
  expect(mayBeSeenTooLate("2027-01-01", "09:00", now("2026-12-31", "22:00:00"))).toBe(true);
  expect(mayBeSeenTooLate("2027-01-01", "12:00", now("2026-12-31", "22:00:00"))).toBe(false);
  expect(mayBeSeenTooLate("2027-01-01", "09:00", now("2026-12-31", "15:00:00"))).toBe(false);
  expect(mayBeSeenTooLate("2026-12-31", "09:00", now("2026-12-31", "02:00:00"))).toBe(true);
  expect(mayBeSeenTooLate("", null, now("2026-12-31", "22:00:00"))).toBe(false);
});

test("the hour of arrival never passes midnight", () => {
  expect(arrivalEnd("16:00", 120)).toBe("18:00");
  expect(arrivalEnd("23:00:00", 120)).toBe("23:59");
  expect(hourText({ start_time: "16:00:00", end_time: "17:00:00", arrival_minutes: null }, el)).toBe("16:00 – 17:00");
  expect(hourText({ start_time: "16:00:00", end_time: "17:00:00", arrival_minutes: 120 }, en)).toBe("Arrival 16:00 to 18:00");
  expect(hourText({ start_time: null, end_time: null, arrival_minutes: 120 }, el)).toBe("");
  at("2026-12-24T08:00:00Z", () => expect(timeLabel("2026-12-24", "16:00:00", false, 120)).toBe("Πέμπτη 24 Δεκεμβρίου, 16:00 με 18:00"));
});

// ── Free hours ────────────────────────────────────────────────
type Hours = { start_time: string; end_time: string }[];
/** Answers like the database: working hours, days off, taken hours. Remembers which weekday was asked */
function database(open: Hours, taken: Hours = [], off = false, error: Error | null = null) {
  const asked: { day?: number } = {};
  const client = {
    from: () => {
      let blocked = false;
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          if (column === "is_blocked") blocked = value as boolean;
          if (column === "day_of_week") asked.day = value as number;
          return query;
        },
        then: (done: (r: unknown) => unknown) => Promise.resolve({ data: blocked ? (off ? [{ id: 1 }] : []) : open, error }).then(done),
      };
      return query;
    },
    rpc: async () => ({ data: taken, error: null }),
  };
  return { asked, free: (date: string, minutes: number) => freeSlots(client as unknown as Parameters<typeof freeSlots>[0], "p", date, minutes) };
}
const morning: Hours = [{ start_time: "09:00:00", end_time: "12:00:00" }];

test("free hours: what fits, without the taken ones, on the right weekday", async () => {
  const db = database(morning, [{ start_time: "10:00:00", end_time: "11:00:00" }]);
  expect(await db.free("2099-01-05", 60)).toEqual(["09:00", "11:00"]); // may touch a booking, not overlap it
  expect(db.asked.day).toBe(1); // a Monday
  expect(await database(morning).free("2099-01-05", 180)).toEqual(["09:00"]);
  expect(await database(morning).free("2099-01-05", 181)).toEqual([]);
});

test("free hours: a day off, two windows that overlap, a lost connection", async () => {
  expect(await database(morning, [], true).free("2099-01-05", 60)).toEqual([]);
  expect(await database([...morning, { start_time: "11:00:00", end_time: "13:00:00" }]).free("2099-01-05", 60)).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00"]);
  await expect(database(morning, [], false, new Error("offline")).free("2099-01-05", 60)).rejects.toThrow("offline");
});

test("minutes and hours", () => {
  expect(timeToMin("09:30:00")).toBe(570);
  expect(minToTime(570)).toBe("09:30");
});
