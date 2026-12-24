// A browser without a window has no push service. This pretend one stands in
// for it in the stories about phone notifications; page and database are real.
import type { BrowserContext } from "@playwright/test";

/** Remembers its address like a browser does, and gives a new one after "unsubscribe" */
export const pretendPush = (context: BrowserContext, service = "https://fcm.googleapis.com/fcm/send/copy-") => context.addInitScript((service) => {
  const at = "test_push_address", allowed = "test_push_permission";
  if (!localStorage.getItem(allowed)) localStorage.setItem(allowed, "granted");
  Object.defineProperty(Notification, "permission", { get: () => localStorage.getItem(allowed) });
  Notification.requestPermission = async () => { localStorage.setItem(allowed, "granted"); return "granted"; };
  const now = () => {
    const n = localStorage.getItem(at);
    return n && {
      endpoint: service + n,
      toJSON: () => ({ endpoint: service + n, keys: { p256dh: "A".repeat(87), auth: "b".repeat(22) } }),
      unsubscribe: async () => { localStorage.removeItem(at); return true; },
    };
  };
  PushManager.prototype.getSubscription = async () => now() as never;
  PushManager.prototype.subscribe = async () => {
    if (!localStorage.getItem(at)) localStorage.setItem(at, crypto.randomUUID());
    return now() as never;
  };
}, service);
