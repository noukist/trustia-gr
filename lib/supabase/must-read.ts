// =============================================================
// lib/supabase/must-read.ts
// =============================================================
// supabase-js does not throw when a read fails: it returns no data and
// an error beside it. A page that looks only at the data then says
// "not found" or "no bookings", and Google removes a profile that
// answered 404 while the database was away for a minute.
//
// Call this for every read that decides what the page IS. It throws, so
// the visitor sees app/[locale]/error.tsx ("Something went wrong", try
// again) and Google gets a 500, which means "come back later".
// Reads for a small extra (a badge, a count) may go on without it.
//
// Use .maybeSingle(), not .single(): for .single() an empty answer is an error too.
// =============================================================

/** `what` appears in the log of the server, never on the page */
export function mustRead(what: string, error: { message: string } | null | undefined): void {
  if (error) throw new Error(`Not read: ${what}: ${error.message}`);
}
