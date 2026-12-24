// =============================================================
// app/api/bookings/[id]/calendar/route.ts
// =============================================================
// A confirmed appointment as a calendar file (.ics). iPhone, Android and
// Outlook open it and offer to add it, with a reminder two hours before
// (or the evening before, for a booking without an hour).
//
// GET, signed-in only. Row level security gives the booking only to its
// two sides.
// =============================================================

import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { arrivalEnd, greekTime } from "@/lib/bookings";

interface Row {
  time_changes: number; booking_date: string; start_time: string | null; end_time: string | null; arrival_minutes: number | null; address: string | null;
  customer_name: string | null; customers: { user_id: string } | null;
  professionals: { user_id: string | null; first_name: string; last_name: string } | null;
}

/** Commas, semicolons and new lines mean something in this format */
const plain = (text: string) => text.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
/** 20270115T100000Z */
const stamp = (at: Date) => at.toISOString().replace(/[-:]|\.\d{3}/g, "");

/** Lines may be up to 75 bytes; a Greek letter takes two */
function fold(line: string): string {
  let out = "", bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > 73) { out += "\r\n "; bytes = 1; }
    out += char;
    bytes += size;
  }
  return out;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const en = request.nextUrl.searchParams.get("lang") === "en";
  const missing = () => new Response(en ? "Not found" : "Δεν βρέθηκε", { status: 404 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return missing();

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response(en ? "Please sign in" : "Συνδέσου πρώτα", { status: 401 });

  const { data } = await supabase
    .from("bookings")
    .select("time_changes, booking_date, start_time, end_time, arrival_minutes, address, customer_name, customers(user_id), professionals(user_id, first_name, last_name)")
    .eq("id", id).eq("status", "confirmed").maybeSingle();
  const b = data as unknown as Row | null;
  // The customer's own row is readable to the customer, so it tells the side
  const isCustomer = b?.customers?.user_id === user.id;
  const isPro      = b?.professionals?.user_id === user.id;
  if (!b || (!isCustomer && !isPro)) return missing();

  const other = isCustomer
    ? `${b.professionals?.first_name ?? ""} ${b.professionals?.last_name ?? ""}`.trim()
    : b.customer_name?.trim() || (en ? "Customer" : "Πελάτης");
  const url = `https://www.trustia.gr${en ? "/en" : ""}/bookings/${id}`;

  let when: string[];
  if (b.start_time) {
    const from = greekTime(b.booking_date, b.start_time);
    // With an arrival window: the two hours in which somebody has to be at home
    const end  = b.arrival_minutes ? arrivalEnd(b.start_time, b.arrival_minutes) : b.end_time;
    const to   = end ? greekTime(b.booking_date, end) : new Date(from.getTime() + 3_600_000);
    when = [`DTSTART:${stamp(from)}`, `DTEND:${stamp(to)}`];
  } else {
    // Whole day; the end is the day after, as the format asks
    const next = new Date(new Date(`${b.booking_date}T00:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);
    when = [`DTSTART;VALUE=DATE:${b.booking_date.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${next.replace(/-/g, "")}`];
  }

  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Trustia//Bookings//EL", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${id}@trustia.gr`, // the same file twice gives one event, not two
    `SEQUENCE:${b.time_changes}`, // a higher number replaces the older time
    `DTSTAMP:${stamp(new Date())}`,
    ...when,
    `SUMMARY:${plain(`${other} (Trustia)`)}`,
    `DESCRIPTION:${plain(url)}`,
    `URL:${url}`,
    ...(b.address ? [`LOCATION:${plain(b.address)}`] : []),
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${plain(other)}`, `TRIGGER:${b.start_time ? "-PT2H" : "-PT5H"}`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", "",
  ];
  return new Response(lines.map(fold).join("\r\n"), {
    headers: {
      "Content-Type":        "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="trustia.ics"',
      "Cache-Control":       "private, no-store",
    },
  });
}
