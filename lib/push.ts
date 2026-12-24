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

// ── One thing at a time ──────────────────────────────────────
// The quiet check of each visit and a press of the switch may meet. Without
// this, the check could save an address that the switch has just given up.
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const mine = queue.then(work, work);
  queue = mine.catch(() => undefined);
  return mine;
}

// ── Who had switched them on here ────────────────────────────
// A browser can lose or give up the address by itself, for example when the
// permission of the phone changes. Then "off" is not what the person chose.
const WANTED = "trustia_push_wanted"; // the id of the person
const wantedBy = () => { try { return localStorage.getItem(WANTED); } catch { return null; } };
function setWanted(userId: string | null) {
  try { if (userId) localStorage.setItem(WANTED, userId); else localStorage.removeItem(WANTED); } catch { /* private mode */ }
}
/** They were on for somebody here and stopped without a press of our switch */
export const pushWasLost = () => wantedBy() !== null;
/** "Not now" after they stopped: do not keep asking */
export const letPushGo = () => setWanted(null);

/** All switches and questions on the page look again */
export const PUSH_CHANGED = "trustia-push-changed";
const tellThePage = () => { window.dispatchEvent(new Event(PUSH_CHANGED)); };

/** On, on another device of this person. On an iPhone that is the icon, seen from Safari */
export async function pushOnElsewhere(): Promise<boolean> {
  const here = "serviceWorker" in navigator ? await currentSubscription().catch(() => null) : null;
  const { data } = await createClient().rpc("push_on_elsewhere", { p_endpoint: here?.endpoint ?? null });
  return data === true; // no answer: we ask, as before
}

/** Tells the database that this device belongs to the person signed in. "gone": the address is dead (migration 119) */
async function save(subscription: PushSubscription): Promise<"saved" | "gone"> {
  const { endpoint, keys } = subscription.toJSON();
  const { error } = await createClient().rpc("save_push_device", {
    p_endpoint: endpoint, p_p256dh: keys?.p256dh, p_auth: keys?.auth,
  });
  if (error?.message === "gone_address") return "gone";
  if (error) throw new Error(error.message);
  return "saved";
}

/** An address of this browser that the database accepts. The phone has already said yes */
async function subscribeAndSave(): Promise<void> {
  const supabase = createClient();
  const { data: key, error } = await supabase.rpc("push_public_key");
  if (error || !key) throw new Error(error?.message ?? "no key yet");
  await register();
  const registration = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: key as string };
  const subscribe = () => registration.pushManager.subscribe(options);
  // One that worked before stays when only the connection fails now
  let isNew = !(await registration.pushManager.getSubscription());
  let subscription = await subscribe().catch(async () => {
    // Left over from another key: that one can receive nothing from us any more
    const old = await registration.pushManager.getSubscription();
    if (!old) throw new Error("subscribe");
    await old.unsubscribe();
    isNew = true;
    return subscribe();
  });
  try {
    if (await save(subscription) === "gone") {
      // The browser keeps a dead address until it is told to give it up
      await subscription.unsubscribe();
      isNew = true;
      subscription = await subscribe();
      if (await save(subscription) === "gone") throw new Error("gone_address");
    }
  } catch (err) {
    if (isNew) await subscription.unsubscribe(); // not "on" here while the database knows nothing
    throw err;
  }
  const { data: { session } } = await supabase.auth.getSession();
  setWanted(session?.user.id ?? null);
}

/** Call it from a press of a button: an iPhone refuses to ask otherwise */
export async function turnPushOn(): Promise<PushState> {
  const answer = await Notification.requestPermission(); // first, before anything slow
  if (answer !== "granted") return answer === "denied" ? "blocked" : "off";
  await inTurn(subscribeAndSave);
  tellThePage();
  return "on";
}

export const turnPushOff = () => inTurn(async () => {
  const subscription = await currentSubscription();
  if (subscription) {
    // The database first: from then on nothing is sent, whatever happens next
    const { error } = await createClient().rpc("remove_push_device", { p_endpoint: subscription.endpoint });
    if (error) throw new Error(error.message);
    await subscription.unsubscribe();
  }
  setWanted(null);
  tellThePage();
});

/** What became of the test. "slow": no answer yet, it may still come */
export type TestResult = "sent" | "renewed" | "slow" | "too_soon" | "failed";

/** Asks the database until the message has left, or 12 seconds have passed */
async function outcome(id: string): Promise<"sent" | "skipped" | "failed" | "slow"> {
  for (let i = 0; i < 12; i++) {
    await new Promise((done) => setTimeout(done, 1000));
    const { data } = await createClient().from("notifications").select("push_status").eq("id", id).maybeSingle();
    const status = data?.push_status;
    if (status === "sent" || status === "skipped" || status === "failed") return status;
  }
  return "slow";
}

export async function sendTestPush(): Promise<TestResult> {
  // First the address: this renews one that has died in the meantime
  await inTurn(subscribeAndSave);
  for (const round of [1, 2]) {
    const { data: id, error } = await createClient().rpc("send_test_push");
    if (error?.message === "too_soon") return "too_soon";
    if (error) throw new Error(error.message);
    await sendWaitingEmails(); // sends the phone messages too
    // The code before migration 119 gave no id: then we cannot follow it
    const result = id ? await outcome(id as string) : "slow";
    if (result === "sent") return round === 1 ? "sent" : "renewed";
    if (result !== "skipped") return result;
    // Only now did the push service say that the address is dead: a new one, once
    if (round === 1) await inTurn(subscribeAndSave);
  }
  return "failed";
}

/** Before signing out: the next person on this device must not get our news */
export async function forgetPushDevice(): Promise<void> {
  try {
    if (!("serviceWorker" in navigator)) return;
    // Never keep somebody waiting at the door
    await Promise.race([turnPushOff(), new Promise((done) => setTimeout(done, 3000))]);
  } catch { /* offline: the next sign-in on this device takes it over */ }
}

const CHECKED = "trustia_push_checked"; // <person> <when>
const CHECK_AGAIN_MS = 3600_000;        // the icon can stay open for days

/**
 * Once an hour while somebody is here: phones change their address now and
 * then, and somebody else may have signed in. A dead or lost address is
 * replaced. Quiet, because nobody asked for anything; when it cannot be
 * done, the switch and the question say so (pushWasLost).
 */
export const refreshPushDevice = (userId: string) => inTurn(async () => {
  try {
    if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) return;
    const [who, when] = (sessionStorage.getItem(CHECKED) ?? "").split(" ");
    if (who === userId && Date.now() - Number(when) < CHECK_AGAIN_MS) return;
    // Nothing to keep alive, or the phone would have to ask again
    if (Notification.permission !== "granted") return;
    if (!(await currentSubscription()) && wantedBy() !== userId) return;
    await subscribeAndSave(); // also picks up a newer sw.js
    sessionStorage.setItem(CHECKED, `${userId} ${Date.now()}`);
  } catch (err) {
    console.warn("[push] not renewed:", err instanceof Error ? err.message : err); // tried again at the next page
  } finally {
    tellThePage();
  }
});
