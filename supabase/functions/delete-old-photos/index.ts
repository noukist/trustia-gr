// =============================================================
// supabase/functions/delete-old-photos/index.ts
// =============================================================
// Deletes the photos of bookings whose time is over (migration 075).
// The database calls it once a day (run_photo_cleanup).
//
// Open to anyone on purpose, because it can do only one thing: delete
// what the database already says is due. It takes no input and tells the
// caller nothing about bookings.
//
// Deployed with the Supabase tools (verify_jwt off), NOT by a merge.
// =============================================================

import { createClient } from "npm:@supabase/supabase-js@2";

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response(null, { status: 405 });

  // Both are put there by Supabase itself
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { data: due, error } = await supabase.rpc("booking_photos_due");
  if (error) {
    console.error("[delete-old-photos] list:", error.message);
    return new Response(null, { status: 500 });
  }
  if (due.length > 0) {
    const { error: failed } = await supabase.storage.from("booking-photos").remove(due);
    if (failed) {
      console.error("[delete-old-photos] delete:", failed.message); // tried again tomorrow
      return new Response(null, { status: 500 });
    }
    console.log(`[delete-old-photos] deleted: ${due.length}`);
  }
  return new Response(null, { status: 204 });
});
