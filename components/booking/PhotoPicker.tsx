// =============================================================
// components/booking/PhotoPicker.tsx
// =============================================================
// Photos of the problem.
//   • PhotoGrid         the small pictures; a press opens one large
//   • AddPhotoButton    camera or gallery; makes them smaller and drops
//                       the place they were taken BEFORE they are sent
//   • useNewPhotos,     for the booking forms: kept on the device until
//     PhotoPicker       the request is sent
// The page of the booking uses the first two (BookingPhotos.tsx).
// =============================================================

"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, X } from "lucide-react";
import Button from "@/components/ui/Button";
import { MAX_BOOKING_PHOTOS, PHOTO_TYPES } from "@/lib/booking-photos";
import { useKeepFocus } from "@/hooks/useKeepFocus";
import { useSay } from "@/lib/say";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { ActionResult } from "./BookingActions";

const round: React.CSSProperties = {
  display: "grid", placeItems: "center", border: "none", borderRadius: "50%", cursor: "pointer",
  backgroundColor: "rgba(0,0,0,0.65)", color: "#fff",
};

export function PhotoGrid({ photos, onRemove, removing }: {
  photos:    { key: string; url: string }[];
  onRemove?: (key: string) => void;
  /** The one that is being deleted right now */
  removing?: string | null;
}) {
  const say = useSay();
  const large = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<{ url: string; name: string } | null>(null);
  if (photos.length === 0) return null;
  return (
    <>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: `repeat(${MAX_BOOKING_PHOTOS}, 1fr)`, gap: "0.5rem", maxWidth: "24rem" }}>
        {photos.map((p, i) => {
          const name = say(`Φωτογραφία ${i + 1}`, `Photo ${i + 1}`);
          return (
            <li key={p.key} style={{ position: "relative", aspectRatio: "1", opacity: removing === p.key ? 0.5 : 1 }}>
              <button
                type="button"
                aria-label={say(`Άνοιξε: ${name}`, `Open: ${name}`)}
                onClick={() => { setOpen({ url: p.url, name }); large.current?.showModal(); }}
                style={{ width: "100%", height: "100%", padding: 0, border: "1px solid var(--color-border)", borderRadius: "10px", overflow: "hidden", cursor: "zoom-in", backgroundColor: "var(--color-bg-light)" }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- private, short-lived address: nothing for the image cache */}
                <img src={p.url} alt={name} style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }} />
              </button>
              {onRemove && (
                <button
                  type="button"
                  aria-label={say(`Αφαίρεσε: ${name}`, `Remove: ${name}`)}
                  disabled={!!removing}
                  onClick={() => onRemove(p.key)}
                  style={{ ...round, position: "absolute", top: "0.25rem", right: "0.25rem", width: "32px", height: "32px" }}
                >
                  {removing === p.key ? <Loader2 size={16} className="animate-spin" /> : <X size={16} />}
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {/* Escape closes it by itself; so does a press anywhere */}
      <dialog
        ref={large}
        aria-label={open?.name}
        onClick={() => large.current?.close()}
        onClose={() => setOpen(null)}
        style={{ margin: "auto", padding: 0, border: "none", background: "none", maxWidth: "94vw", maxHeight: "92vh" }}
      >
        {open && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
            <img src={open.url} alt={open.name} style={{ display: "block", maxWidth: "94vw", maxHeight: "92vh", borderRadius: "10px" }} />
            <button type="button" aria-label={say("Κλείσιμο", "Close")} style={{ ...round, position: "absolute", top: "0.5rem", right: "0.5rem", width: "44px", height: "44px" }}>
              <X size={22} />
            </button>
          </>
        )}
      </dialog>
    </>
  );
}

export function AddPhotoButton({ room, busy, disabled, onPhotos }: {
  /** How many more fit */
  room:      number;
  busy?:     boolean;
  disabled?: boolean;
  onPhotos:  (photos: Blob[]) => void | Promise<void>;
}) {
  const say = useSay();
  const input = useRef<HTMLInputElement>(null);
  const [preparing, setPreparing] = useState(false);
  const [problem, setProblem] = useState("");

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])];
    e.target.value = ""; // so that the same photo can be picked again
    if (files.length === 0) return;
    setProblem("");
    setPreparing(true);
    const ready: Blob[] = [];
    let unreadable = 0;
    // One after the other: three large photos at once can be too much for an old phone
    for (const file of files.slice(0, room)) {
      try { ready.push(await shrinkPhoto(file)); } catch { unreadable++; }
    }
    if (unreadable > 0) setProblem(say("Κάποιο αρχείο δεν ανοίγει ως φωτογραφία. Δοκίμασε άλλη.", "One of the files does not open as a photo. Try another one."));
    else if (files.length > room) setProblem(say(`Χωράνε έως ${MAX_BOOKING_PHOTOS} φωτογραφίες. Κρατήσαμε τις πρώτες.`, `Up to ${MAX_BOOKING_PHOTOS} photos fit. We kept the first ones.`));
    if (ready.length > 0) await onPhotos(ready);
    setPreparing(false);
  }

  return (
    <>
      {room > 0 && (
        <div>
          <input ref={input} type="file" accept={PHOTO_TYPES} multiple hidden onChange={pick} data-testid="photo-input" />
          <Button type="button" variant="outline" size="sm" icon={Camera} loading={preparing || busy} disabled={disabled} onClick={() => input.current?.click()}>
            {say("Πρόσθεσε φωτογραφία", "Add a photo")}
          </Button>
        </div>
      )}
      {problem && <ActionResult ok={false}>{problem}</ActionResult>}
    </>
  );
}

// ── For the booking forms ─────────────────────────────────────
export interface NewPhoto { key: string; url: string; blob: Blob }

export function useNewPhotos() {
  const [photos, setPhotos] = useState<NewPhoto[]>([]);
  // The previews hold memory until they are let go
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), []);
  return {
    photos,
    add: (blobs: Blob[]) => {
      const more = blobs.map((blob) => ({ key: crypto.randomUUID(), url: URL.createObjectURL(blob), blob }));
      urls.current.push(...more.map((p) => p.url));
      setPhotos((now) => [...now, ...more].slice(0, MAX_BOOKING_PHOTOS));
    },
    remove: (key: string) => setPhotos((now) => now.filter((p) => p.key !== key)),
  };
}

export function PhotoPicker({ value, disabled }: { value: ReturnType<typeof useNewPhotos>; disabled?: boolean }) {
  const say = useSay();
  const box = useRef<HTMLDivElement>(null);
  useKeepFocus(box, value.photos.length);
  return (
    <div ref={box} role="group" aria-labelledby="booking-photos-label" style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
      <span id="booking-photos-label" style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}>
        {say("Φωτογραφία του προβλήματος (προαιρετική)", "Photo of the problem (optional)")}
      </span>
      <PhotoGrid photos={value.photos} onRemove={disabled ? undefined : value.remove} />
      <AddPhotoButton room={MAX_BOOKING_PHOTOS - value.photos.length} disabled={disabled} onPhotos={value.add} />
      <span style={{ fontSize: "0.75rem", lineHeight: 1.5, color: "var(--color-text-muted)" }}>
        {say(`Έως ${MAX_BOOKING_PHOTOS}. Τις βλέπει μόνο ο επαγγελματίας. Αφαιρούμε την τοποθεσία που γράφει μέσα το κινητό.`,
             `Up to ${MAX_BOOKING_PHOTOS}. Only the professional sees them. We remove the location that the phone writes inside.`)}
      </span>
    </div>
  );
}
