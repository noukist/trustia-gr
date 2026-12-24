// =============================================================
// app/api/inbox/file/route.ts
// =============================================================
// GET /api/inbox/file?email=…&file=…
// A file that came with an email of the shared inbox. It stays at
// Resend; the Edge Function "inbox-email" checks that the person may read
// the inbox and gives a link that works for a short time.
// =============================================================

import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const sorry = (text: string, status: number) =>
  new NextResponse(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: NextRequest) {
  const email      = request.nextUrl.searchParams.get("email");
  const attachment = request.nextUrl.searchParams.get("file");

  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke("inbox-email", { body: { email, attachment }, signal: AbortSignal.timeout(15_000) });
  if (error || !data?.url) {
    const status = (error?.context as Response | undefined)?.status;
    if (status === 410) return sorry("Το αρχείο δεν υπάρχει πια: φυλάσσεται για περιορισμένο διάστημα.", 410);
    if (status === 404 || status === 400) return sorry("Δεν βρέθηκε, ή δεν έχεις δικαίωμα να το δεις.", 404);
    console.error("[inbox] file:", error?.message);
    return sorry("Το αρχείο δεν άνοιξε. Δοκίμασε ξανά σε λίγο.", 502);
  }
  return NextResponse.redirect(data.url, { headers: { "Cache-Control": "no-store" } });
}
