// =============================================================
// components/push/PushKeeper.tsx
// =============================================================
// In the layout of every page. Two quiet jobs for people signed in:
//   • once per visit, tells the database that this device is still theirs
//   • when Trustia was opened from its icon, asks about notifications.
//     On an iPhone this is the first moment it is possible at all
// =============================================================

"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { withSession } from "@/lib/supabase/on-demand";

// Loaded only for people signed in: nobody else has a use for it. When the
// file does not arrive, the question is left out and the page stays as it is
// "loading" is not decoration: without it next/dynamic adds no Suspense boundary, and
// React then holds back every change on the page, typed text too, until this arrives
const PushInvite = dynamic(() => import("@/components/push/PushSwitch").then((m) => m.PushInvite).catch(() => () => null), { loading: () => null });

export default function PushKeeper() {
  const [ask, setAsk] = useState(false);
  useEffect(() => withSession((supabase) => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const id = session?.user.id;
      if (!id) { setAsk(false); return; }
      // Not inside this callback: the sign-in is still being written
      setTimeout(async () => {
        const push = await import("@/lib/push").catch(() => null);
        if (!push) return; // connection lost: the next visit does it
        setAsk(push.isInstalled());
        void push.refreshPushDevice(id);
      }, 0);
    });
    return () => subscription.unsubscribe();
  }), []);

  if (!ask) return null;
  return <div style={{ maxWidth: "640px", margin: "0 auto", padding: "1rem 1rem 0" }}><PushInvite inApp /></div>;
}
