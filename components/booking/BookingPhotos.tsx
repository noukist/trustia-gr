// =============================================================
// components/booking/BookingPhotos.tsx
// =============================================================
// The photos of the problem, on the page of the booking. The customer
// adds and removes them; the professional only looks.
//
// Read in the browser and not by the page: the page asks again every 30
// seconds, and each time the photos would get new addresses and be
// downloaded from the start.
// =============================================================

"use client";

import { useCallback, useEffect, useState, useRef } from "react";
import { MAX_BOOKING_PHOTOS, addBookingPhotos, deleteBookingPhoto, readBookingPhotos, type BookingPhoto } from "@/lib/booking-photos";
import { createClient } from "@/lib/supabase/client";
import { useKeepFocus } from "@/hooks/useKeepFocus";
import { useSay } from "@/lib/say";
import { ActionResult } from "./BookingActions";
import { AddPhotoButton, PhotoGrid } from "./PhotoPicker";

const LINKS_LAST_MS = 50 * 60_000; // they open for an hour

export default function BookingPhotos({ bookingId, mine, canAdd }: {
  bookingId: string;
  /** The customer's own booking */
  mine:      boolean;
  canAdd:    boolean;
}) {
  const say = useSay();
  const [photos, setPhotos] = useState<BookingPhoto[] | null>(null);
  const [working, setWorking] = useState<string | null>(null); // "add", or the path being deleted
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const box = useRef<HTMLDivElement>(null);
  useKeepFocus(box, photos?.length, working === null);

  const read = useCallback(async () => {
    try { setPhotos(await readBookingPhotos(createClient(), bookingId)); }
    catch (error) {
      console.error("[booking-photos] read:", error);
      setResult({ ok: false, text: say("Οι φωτογραφίες δεν φορτώθηκαν. Ανανέωσε τη σελίδα.", "The photos did not load. Reload the page.") });
    }
  }, [bookingId, say]);

  useEffect(() => {
    let readAt = Date.now();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set after the answer has come, not at once
    void read();
    // A tab left open for hours has addresses that no longer open
    const back = () => {
      if (document.visibilityState !== "visible" || Date.now() - readAt < LINKS_LAST_MS) return;
      readAt = Date.now();
      void read();
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [read]);

  async function add(blobs: Blob[]) {
    setResult(null);
    setWorking("add");
    const lost = await addBookingPhotos(createClient(), bookingId, blobs);
    await read();
    setWorking(null);
    setResult(lost === 0
      ? { ok: true, text: say("Προστέθηκε. Την βλέπει και ο επαγγελματίας.", "Added. The professional sees it too.") }
      : { ok: false, text: say("Δεν ανέβηκε. Δες τη σύνδεσή σου και δοκίμασε ξανά.", "It was not uploaded. Check your connection and try again.") });
  }

  async function remove(path: string) {
    setResult(null);
    setWorking(path);
    const ok = await deleteBookingPhoto(createClient(), path).catch(() => false);
    if (ok) setPhotos((now) => now?.filter((p) => p.path !== path) ?? null);
    setWorking(null);
    setResult(ok
      ? { ok: true, text: say("Η φωτογραφία σβήστηκε.", "The photo was deleted.") }
      : { ok: false, text: say("Δεν σβήστηκε. Δοκίμασε ξανά.", "It was not deleted. Try again.") });
  }

  // Nothing to look at and nothing to do: no empty box
  if (!result && !photos?.length && !(photos && canAdd)) return null;

  return (
    <div ref={box} role="group" aria-label={say("Φωτογραφίες του προβλήματος", "Photos of the problem")} style={{ display: "flex", flexDirection: "column", gap: "0.625rem" }}>
      <PhotoGrid photos={(photos ?? []).map((p) => ({ key: p.path, url: p.url }))} onRemove={mine ? remove : undefined} removing={working === "add" ? null : working} />
      {photos && canAdd && <AddPhotoButton room={MAX_BOOKING_PHOTOS - photos.length} busy={working === "add"} disabled={working !== null} onPhotos={add} />}
      {result && <ActionResult ok={result.ok}>{result.text}</ActionResult>}
      {mine && photos && (photos.length > 0 || canAdd) && (
        <p style={{ margin: 0, fontSize: "0.75rem", lineHeight: 1.5, color: "var(--color-text-muted)" }}>
          {say("Τις βλέπει μόνο ο επαγγελματίας αυτού του αιτήματος. Σβήνονται 30 μέρες μετά το ραντεβού, ή 3 μέρες αν δεν προχωρήσει.", "Only the professional of this request sees them. They are deleted 30 days after the appointment, or 3 days if it does not go ahead.")}
          {photos.length > 0 && <>{" "}{say("Αν στείλεις το ίδιο αίτημα σε άλλον επαγγελματία, πάνε μαζί.", "If you send the same request to another professional, they go along.")}</>}
        </p>
      )}
    </div>
  );
}
