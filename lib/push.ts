// =============================================================
// lib/push.ts: phone notifications, in the browser
// =============================================================
// Switches them on and off on THIS device. Each phone or computer is
// separate. The buttons are in components/push/, the messages arrive in
// public/sw.js, the rules are in migration 038.
//
// WHAT PHONES ALLOW (checked December 2026)
//   Android, computers   from the browser
//   iPhone, iPad         iOS 16.4 or later, and only when Trustia is
//                        opened from its icon on the Home Screen
//   Inside Facebook, Instagram and similar apps   never
//   After a "no" a site cannot ask again. So we ask the phone only after
//   the person pressed our own button.
//
// BROWSER ONLY.
// =============================================================

import { createClient } from "@/lib/supabase/client";
import { sendWaitingEmails } from "@/app/actions/send-notification-emails";

export type PushState =
  | "on" | "off"
  | "blocked"      // the person said no to the phone; only its settings can change that
  | "ios-install"  // iPhone in a browser: first the icon on the Home Screen
  | "in-app"       // inside another app: open it in a real browser
  | "unsupported"; // too old

const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); // an iPad says it is a Mac

/** On a computer the notification comes to that computer, not to the phone */
export const isPhone = () => isIos() || /Android|Mobile/.test(navigator.userAgent);

/** Opened from the icon on the Home Screen, not in a browser tab */
export const isInstalled = () =>
  window.matchMedia("(display-mode: standalone)").matches
  || (navigator as { standalone?: boolean }).standalone === true;

const register = () => navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export async function pushState(): Promise<PushState> {
  if (/FBAN|FBAV|Instagram|Line\/|TikTok|musical_ly|; wv\)/.test(navigator.userAgent)) return "in-app";
  if (isIos() && !isInstalled()) return "ios-install";
  if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && (await currentSubscription()) ? "on" : "off";
}

/** Tells the database that this device belongs to the person signed in */
async function save(subscription: PushSubscription): Promise<void> {
  const { endpoint, keys } = subscription.toJSON();
  const { error } = await createClient().rpc("save_push_device", {
    p_endpoint: endpoint, p_p256dh: keys?.p256dh, p_auth: keys?.auth,
  });
  if (error) throw new Error(error.message);
}

/** Call it from a press of a button: an iPhone refuses to ask otherwise */
export async function turnPushOn(): Promise<PushState> {
  const answer = await Notification.requestPermission(); // first, before anything slow
  if (answer !== "granted") return answer === "denied" ? "blocked" : "off";

  const { data: key, error } = await createClient().rpc("push_public_key");
  if (error || !key) throw new Error(error?.message ?? "no key yet");
  await register();
  const registration = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: key as string };
  const subscription = await registration.pushManager.subscribe(options).catch(async () => {
    // Left over from another key: that one can receive nothing from us any more
    const old = await registration.pushManager.getSubscription();
    if (!old) throw new Error("subscribe");
    await old.unsubscribe();
    return registration.pushManager.subscribe(options);
  });
  try {
    await save(subscription);
  } catch (err) {
    await subscription.unsubscribe(); // not "on" here while the database knows nothing
    throw err;
  }
  return "on";
}

export async function turnPushOff(): Promise<void> {
  const subscription = await currentSubscription();
  if (!subscription) return;
  // The database first: from then on nothing is sent, whatever happens next
  const { error } = await createClient().rpc("remove_push_device", { p_endpoint: subscription.endpoint });
  if (error) throw new Error(error.message);
  await subscription.unsubscribe();
}

export async function sendTestPush(): Promise<"sent" | "too_soon"> {
  const { error } = await createClient().rpc("send_test_push");
  if (error && error.message !== "too_soon") throw new Error(error.message);
  if (error) return "too_soon";
  await sendWaitingEmails(); // sends the phone messages too
  return "sent";
}

/** Before signing out: the next person on this device must not get our news */
export async function forgetPushDevice(): Promise<void> {
  try {
    if (!("serviceWorker" in navigator)) return;
    // Never keep somebody waiting at the door
    await Promise.race([turnPushOff(), new Promise((done) => setTimeout(done, 3000))]);
  } catch { /* offline: the next sign-in on this device takes it over */ }
}

/**
 * Once per visit: phones change their address now and then, and somebody
 * else may have signed in. Quiet, because nobody asked for anything.
 */
export async function refreshPushDevice(userId: string): Promise<void> {
  try {
    const mark = "trustia_push_saved";
    if (!("serviceWorker" in navigator) || sessionStorage.getItem(mark) === userId) return;
    const subscription = await currentSubscription();
    if (!subscription) return;
    await register(); // also picks up a newer sw.js
    await save(subscription);
    sessionStorage.setItem(mark, userId);
  } catch { /* tried again on the next visit */ }
}
