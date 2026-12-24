// =============================================================
// supabase/functions/send-notification-emails/push.ts
// =============================================================
// Sends the waiting notifications to the phones that asked for them
// ("web push", migration 038). Called by index.ts before the emails.
//
// HOW IT WORKS
//   Each device gave us an address at its push service (Google, Apple,
//   Mozilla, Microsoft) and two keys. The message is encrypted with them,
//   so that service carries it without being able to read it. It is signed
//   with OUR key pair, made here on the first run (push_keys).
//   On the phone, public/sw.js shows it.
//
// A DEVICE THAT IS GONE (404, 410: switched off, app removed) is deleted,
// and its address is not accepted again (migration 119).
// =============================================================

import webpush from "npm:web-push@3.6.7";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

const PER_ROUND  = 50;
const AT_ONCE    = 10;            // one slow phone must not hold up the others
const ENOUGH_MS  = 30_000;        // then the emails get their turn; the clock (118) comes back for the rest
const MAX_AGE_MS = 24 * 3600_000; // an older notification is no longer news
const KEEP_S     = 12 * 3600;     // how long the push service keeps trying a phone that is off
const CONTACT    = "https://www.trustia.gr/contact"; // where the push services can reach us

interface Row {
  id: string; user_id: string; title: string; body: string; link: string | null;
  kind: string | null; booking_id: string | null;
}
interface Device { id: string; endpoint: string; p256dh: string; auth: string }
type Keys = { publicKey: string; privateKey: string };

/** Our key pair; made once and kept */
async function ourKeys(supabase: SupabaseClient): Promise<Keys> {
  const read = async (): Promise<Keys | null> => {
    const { data, error } = await supabase.from("push_keys").select("public_key, private_key").maybeSingle();
    if (error) throw new Error(error.message);
    return data && { publicKey: data.public_key, privateKey: data.private_key };
  };
  const kept = await read();
  if (kept) return kept;

  const made = webpush.generateVAPIDKeys();
  // Two first runs at once: the first row stays, and both read that one
  const { error } = await supabase.from("push_keys")
    .upsert({ one: true, public_key: made.publicKey, private_key: made.privateKey }, { onConflict: "one", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
  const saved = await read();
  if (!saved) throw new Error("the key pair was not saved");
  return saved;
}

export async function sendWaitingPushes(supabase: SupabaseClient): Promise<void> {
  const keys = await ourKeys(supabase);

  // Until nobody waits: a long queue once left the newest one behind
  const started = Date.now();
  while (Date.now() - started < ENOUGH_MS) {
    const { data: waiting, error } = await supabase
      .from("notifications")
      .select("id")
      .eq("push_status", "pending")
      .gte("created_at", new Date(Date.now() - MAX_AGE_MS).toISOString())
      .order("created_at")
      .limit(PER_ROUND);
    if (error) throw new Error(error.message);
    if (!waiting?.length) return;

    for (let i = 0; i < waiting.length; i += AT_ONCE)
      await Promise.all(waiting.slice(i, i + AT_ONCE).map(({ id }) => sendOne(supabase, id, keys)));
  }
}

async function sendOne(supabase: SupabaseClient, id: string, keys: Keys): Promise<void> {
  // Take it first: if two calls run at once, only one gets the row back
  const { data: row, error: takeError } = await supabase
    .from("notifications")
    .update({ push_status: "sending" })
    .eq("id", id)
    .eq("push_status", "pending")
    .select("id, user_id, title, body, link, kind, booking_id")
    .maybeSingle<Row>();
  if (takeError) throw new Error(takeError.message);
  if (!row) return;

  const status = await sendToDevices(supabase, row, keys).catch((err) => {
    console.error("[push] not sent:", err instanceof Error ? err.message : err);
    return "failed" as const;
  });
  await supabase.from("notifications").update({ push_status: status }).eq("id", id);
}

/** To all devices of the person. "sent" if at least one push service took it */
async function sendToDevices(supabase: SupabaseClient, row: Row, keys: Keys): Promise<"sent" | "failed" | "skipped"> {
  const [{ data: devices, error }, { data: customer }] = await Promise.all([
    supabase.from("push_devices").select("id, endpoint, p256dh, auth").eq("user_id", row.user_id).returns<Device[]>(),
    supabase.from("customers").select("language").eq("user_id", row.user_id).maybeSingle(),
  ]);
  if (error) throw new Error(error.message);
  if (!devices?.length) return "skipped";

  // Only pages of our own site, in the reader's language
  const path = row.link?.startsWith("/") && !row.link.startsWith("//") ? row.link : "/my-bookings";
  const message = JSON.stringify({
    title: row.title,
    body:  row.body.slice(0, 300), // a message may hold 4 KB in all
    url:   `${customer?.language === "en" ? "/en" : ""}${path}`,
    // Newer news about the same booking replaces the older on the screen
    tag:   row.booking_id ?? row.id,
  });

  const results = await Promise.all(devices.map(async (device) => {
    try {
      const request = webpush.generateRequestDetails(
        { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
        message,
        { vapidDetails: { subject: CONTACT, ...keys }, TTL: KEEP_S, urgency: "high", contentEncoding: "aes128gcm" },
      );
      const res = await fetch(request.endpoint, {
        method:   "POST",
        headers:  request.headers as Record<string, string>,
        body:     new Uint8Array(request.body!),
        redirect: "error", // a push service never sends us elsewhere
        signal:   AbortSignal.timeout(10_000),
      });
      if (res.ok) { await res.body?.cancel(); return "sent"; }
      if (res.status === 404 || res.status === 410) {
        await res.body?.cancel();
        // Remembered as dead (119): the browser would hand us the same address again
        const { error: goneError } = await supabase.rpc("push_device_gone", { p_id: device.id });
        if (goneError) console.error("[push] dead device not removed:", goneError.message);
        return "gone";
      }
      // The address of the device stays out of the log: it is a secret
      console.error("[push]", new URL(device.endpoint).hostname, "answered", res.status, (await res.text()).slice(0, 200));
    } catch (err) {
      console.error("[push]", new URL(device.endpoint).hostname, "failed:", err instanceof Error ? err.name : "error");
    }
    return "failed";
  }));
  if (results.includes("sent")) return "sent";
  return results.includes("failed") ? "failed" : "skipped";
}
