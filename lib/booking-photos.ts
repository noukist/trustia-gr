// =============================================================
// lib/booking-photos.ts
// =============================================================
// Photos of the problem, in the private bucket `booking-photos`.
// Who may see, add or delete them is decided by the database
// (migration 075), not here.
//
// A file is called <booking id>/<1-3>.jpg. The free number is the free
// place, so a fourth photo has no name to be saved under.
// =============================================================

import type { SupabaseClient } from "@supabase/supabase-js";

export const MAX_BOOKING_PHOTOS = 3;
/** Listing these makes an iPhone hand over its photos as JPEG */
export const PHOTO_TYPES = "image/jpeg,image/png,image/webp";

const PLACES = Array.from({ length: MAX_BOOKING_PHOTOS }, (_, i) => `${i + 1}.jpg`);
const TOO_SLOW_MS = 45_000;

const bucket = (supabase: SupabaseClient) => supabase.storage.from("booking-photos");

export interface BookingPhoto { path: string; url: string }

/** Addresses that open for one hour, only for whoever may see the booking */
export async function readBookingPhotos(supabase: SupabaseClient, bookingId: string): Promise<BookingPhoto[]> {
  const { data: files, error } = await bucket(supabase).list(bookingId, { sortBy: { column: "name", order: "asc" } });
  if (error) throw error;
  if (files.length === 0) return [];
  const { data: links, error: linkError } = await bucket(supabase).createSignedUrls(files.map((f) => `${bookingId}/${f.name}`), 3600);
  if (linkError) throw linkError;
  return links.flatMap((l) => (l.path && l.signedUrl ? [{ path: l.path, url: l.signedUrl }] : []));
}

/** Saves the photos in the free places, and says how many did not make it */
export async function addBookingPhotos(supabase: SupabaseClient, bookingId: string, photos: Blob[]): Promise<number> {
  const { data: files, error } = await bucket(supabase).list(bookingId);
  if (error) return photos.length;
  const free = PLACES.filter((place) => !files.some((f) => f.name === place));

  const saved = await Promise.all(photos.map(async (photo, i) => {
    if (!free[i]) return false;
    // A lost connection must not leave the button turning for ever
    const slow = new Promise<{ error: Error }>((done) => setTimeout(() => done({ error: new Error("too slow") }), TOO_SLOW_MS));
    const { error: failed } = await Promise.race([
      bucket(supabase).upload(`${bookingId}/${free[i]}`, photo, { contentType: "image/jpeg", upsert: false }), slow,
    ]);
    if (failed) console.error("[booking-photos] upload:", failed.message);
    return !failed;
  }));
  return saved.filter((ok) => !ok).length;
}

export async function deleteBookingPhoto(supabase: SupabaseClient, path: string): Promise<boolean> {
  const { data, error } = await bucket(supabase).remove([path]);
  return !error && data.length === 1; // a file we may not delete is simply not in the answer
}

/** "Send the same request to someone else": the photos go along */
export async function copyBookingPhotos(supabase: SupabaseClient, fromId: string, toId: string): Promise<void> {
  const { data: files } = await bucket(supabase).list(fromId);
  await Promise.all((files ?? []).map(async ({ name }) => {
    const { error } = await bucket(supabase).copy(`${fromId}/${name}`, `${toId}/${name}`);
    if (error) console.error("[booking-photos] copy:", error.message);
  }));
}
