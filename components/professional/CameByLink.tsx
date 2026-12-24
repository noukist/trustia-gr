// =============================================================
// components/professional/CameByLink.tsx
// =============================================================
// Draws nothing. Rendered on the profile only for a signed-in person who
// opened it from the professional's own link, QR or invitation: tells the
// database, which counts different people and not visits (migration 152).
// =============================================================

"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";

export default function CameByLink({ professionalId }: { professionalId: string }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    createClient().rpc("came_by_link", { p_professional_id: professionalId })
      .then(({ error }) => { if (error) console.warn("[CameByLink]", error.message); }); // the visitor loses nothing
  }, [professionalId]);
  return null;
}
