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
import { PushInvite } from "@/components/push/PushSwitch";
import { isInstalled, refreshPushDevice } from "@/lib/push";
import { createClient } from "@/lib/supabase/client";

export default function PushKeeper() {
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    const { data: { subscription } } = createClient().auth.onAuthStateChange((_event, session) => {
      const id = session?.user.id;
      setAsk(!!id && isInstalled());
      // Not inside this callback: the sign-in is still being written
      if (id) setTimeout(() => void refreshPushDevice(id), 0);
    });
    return () => subscription.unsubscribe();
  }, []);

  if (!ask) return null;
  return <div style={{ maxWidth: "640px", margin: "0 auto", padding: "1rem 1rem 0" }}><PushInvite inApp /></div>;
}
