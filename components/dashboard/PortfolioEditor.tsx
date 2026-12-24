// =============================================================
// components/dashboard/PortfolioEditor.tsx
// =============================================================
// Client component — portfolio photo management for a professional.
//
// LAYOUT
//   - Section header with title, subtitle, photo count, and upload button
//   - Responsive photo grid (2 cols mobile → 4 cols desktop)
//   - Each thumbnail has a hover overlay with caption + delete button
//   - Click-to-edit inline caption (input → blur or Enter to save)
//   - Inline delete confirmation before commit
//   - Empty state with instructions
//   - Max-photos warning when limit reached
//
// DATA
//   portfolio_photos table — filtered by professional_id, deleted_at IS NULL,
//   ordered by sort_order, limited to 20.
//
// MUTATIONS
//   Add:    Upload file → Supabase Storage → INSERT portfolio_photos row
//   Pair:   Two files, one row: photo_url = before, after_photo_url = after
//   Edit:   UPDATE caption by id
//   Delete: Soft-delete — UPDATE deleted_at = now()
//
// STORAGE
//   Bucket: "portfolio"
//   Path:   {userId}/{random}.jpg
//   RLS:    first folder segment must equal auth.uid()
//
// VALIDATION
//   - Allowed types: image/jpeg, image/png, image/webp
//   - Max file size: 25 MB; lib/shrink-photo.ts makes it far smaller than
//     the 5 MB limit of the bucket before the upload
//   - Max photos: 20
// =============================================================

"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { Upload, Trash2, X, Loader2, AlertCircle, Columns2, ImageIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { useSay } from "@/lib/say";
import { shrinkPhoto } from "@/lib/shrink-photo";
import BeforeAfterForm from "@/components/dashboard/BeforeAfterForm";

// ── Constants ──────────────────────────────────────────────────
const MAX_PHOTOS      = 20;
const MAX_FILE_SIZE   = 25 * 1024 * 1024; // as picked; photos are shrunk before the upload
const ALLOWED_TYPES   = ["image/jpeg", "image/png", "image/webp"];

// ── Types ──────────────────────────────────────────────────────
interface PortfolioPhoto {
  id:            string;
  photo_url:     string;
  thumbnail_url: string | null;
  caption:       string | null;
  is_before_after: boolean;
  after_photo_url: string | null; // only for a before/after pair
  sort_order:    number;
}

interface PortfolioEditorProps {
  professionalId: string;
  userId:         string; // auth.uid() — needed for storage RLS path
}

// =============================================================
// MAIN COMPONENT
// =============================================================
export default function PortfolioEditor({ professionalId, userId }: PortfolioEditorProps) {
  const t        = useTranslations("dashboard.portfolio");
  const say      = useSay();
  const supabase = useMemo(() => createClient(), []);

  // ── File input ref ─────────────────────────────────────────
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── State ──────────────────────────────────────────────────
  const [photos,       setPhotos]       = useState<PortfolioPhoto[]>([]);
  const [loading,      setLoading]      = useState(true);
  const [uploading,    setUploading]    = useState(false);
  const [globalError,  setGlobalError]  = useState("");
  const [pairOpen,     setPairOpen]     = useState(false); // the before/after form

  // Caption edit state (one at a time)
  const [editCaptionId,    setEditCaptionId]    = useState<string | null>(null);
  const [editCaptionValue, setEditCaptionValue] = useState("");
  const [captionSaving,    setCaptionSaving]    = useState(false);

  // Delete confirmation state
  const [deleteId, setDeleteId] = useState<string | null>(null);

  // ── Fetch photos ───────────────────────────────────────────
  const fetchPhotos = useCallback(async () => {
    const { data } = await supabase
      .from("portfolio_photos")
      .select("id, photo_url, thumbnail_url, caption, is_before_after, after_photo_url, sort_order")
      .eq("professional_id", professionalId)
      .is("deleted_at", null)
      .order("sort_order")
      .limit(MAX_PHOTOS);

    setPhotos((data ?? []) as PortfolioPhoto[]);
    setLoading(false);
  }, [professionalId, supabase]);

  useEffect(() => { fetchPhotos(); }, [fetchPhotos]);

  // ── Adding photos ──────────────────────────────────────────
  /** What is wrong with a picked file, or "" */
  function fileProblem(file: File): string {
    if (!ALLOWED_TYPES.includes(file.type)) return t("errorType");
    if (file.size > MAX_FILE_SIZE) return t("errorSize");
    return "";
  }

  /**
   * Uploads one photo, or a before/after pair, and adds it as one row.
   * If any part fails, the files already uploaded are removed again.
   * Returns an error text, or "".
   */
  async function addPhotos(files: [File] | [File, File], caption: string | null): Promise<string> {
    const bucket = supabase.storage.from("portfolio");
    const paths: string[] = [];
    try {
      for (const file of files) {
        const path = `${userId}/${crypto.randomUUID()}.jpg`; // first folder = own user id (storage policy)
        const { error } = await bucket.upload(path, await shrinkPhoto(file), { upsert: false, contentType: "image/jpeg" });
        if (error) throw error;
        paths.push(path);
      }
      const [photoUrl, afterUrl] = paths.map((path) => bucket.getPublicUrl(path).data.publicUrl);
      const { error } = await supabase.from("portfolio_photos").insert({
        professional_id: professionalId,
        photo_url:       photoUrl,
        thumbnail_url:   photoUrl, // same URL; no server-side thumbnail generation
        caption,
        is_before_after: Boolean(afterUrl),
        after_photo_url: afterUrl ?? null,
        sort_order:      Math.max(-1, ...photos.map((p) => p.sort_order)) + 1,
      });
      if (error) throw error;
    } catch (error) {
      console.error("[portfolio] upload failed:", error);
      if (paths.length > 0) await bucket.remove(paths);
      return t("errorUpload");
    }
    await fetchPhotos();
    return "";
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Reset input so the same file can be re-selected if needed
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!file) return;

    const problem = fileProblem(file);
    setGlobalError(problem);
    if (problem) return;

    setUploading(true);
    setGlobalError(await addPhotos([file], null));
    setUploading(false);
  }

  // ── Caption edit handlers ──────────────────────────────────
  function startCaptionEdit(photo: PortfolioPhoto) {
    setEditCaptionId(photo.id);
    setEditCaptionValue(photo.caption ?? "");
    setDeleteId(null); // cancel any pending delete
  }

  async function saveCaptionEdit() {
    if (!editCaptionId) return;
    setCaptionSaving(true);
    setGlobalError("");

    const { error } = await supabase
      .from("portfolio_photos")
      .update({ caption: editCaptionValue.trim() || null })
      .eq("id", editCaptionId);

    // Keep the box open with what was typed, so that Enter tries again
    if (error) {
      setGlobalError(say("Η λεζάντα δεν αποθηκεύτηκε. Δοκίμασε ξανά.", "The caption was not saved. Please try again."));
      setCaptionSaving(false);
      return;
    }
    // Optimistic local update to avoid full refetch
    setPhotos((prev) =>
      prev.map((p) =>
        p.id === editCaptionId
          ? { ...p, caption: editCaptionValue.trim() || null }
          : p
      )
    );

    setEditCaptionId(null);
    setEditCaptionValue("");
    setCaptionSaving(false);
  }

  // ── Delete handler ─────────────────────────────────────────
  async function handleDelete(id: string) {
    setGlobalError("");

    const { error } = await supabase
      .from("portfolio_photos")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id);

    if (error) {
      setGlobalError(t("errorDelete"));
    } else {
      setDeleteId(null);
      await fetchPhotos();
    }
  }

  // ── Shared style helpers ───────────────────────────────────
  const actionBtn = (bg = "var(--color-primary-fill)"): React.CSSProperties => ({
    display:         "inline-flex",
    alignItems:      "center",
    gap:             "0.35rem",
    padding:         "0.5rem 0.9rem",
    backgroundColor: bg,
    color:           "#fff",
    border:          "none",
    borderRadius:    "8px",
    fontSize:        "0.8125rem",
    fontWeight:      700,
    fontFamily:      "inherit",
    cursor:          "pointer",
    whiteSpace:      "nowrap",
  });

  const ghostBtn = (color = "var(--color-text-muted)"): React.CSSProperties => ({
    display:     "inline-flex",
    alignItems:  "center",
    gap:         "0.3rem",
    background:  "none",
    border:      "none",
    cursor:      "pointer",
    padding:     "0.25rem 0.5rem",
    borderRadius:"6px",
    fontSize:    "0.8125rem",
    fontFamily:  "inherit",
    color,
    whiteSpace:  "nowrap",
  });

  const atLimit = photos.length >= MAX_PHOTOS;

  // ── Render ─────────────────────────────────────────────────
  return (
    <div
      style={{
        marginTop:       "1.5rem",
        backgroundColor: "var(--color-bg-elevated)",
        border:          "1.5px solid var(--color-border)",
        borderRadius:    "14px",
        padding:         "1.5rem",
      }}
    >
      {/* ── Section header ── */}
      <div
        style={{
          display:        "flex",
          justifyContent: "space-between",
          alignItems:     "flex-start",
          gap:            "1rem",
          marginBottom:   "1.25rem",
          paddingBottom:  "1rem",
          borderBottom:   "1px solid var(--color-border)",
          flexWrap:       "wrap",
        }}
      >
        <div>
          <p
            style={{
              fontWeight: 700,
              fontSize:   "0.9375rem",
              color:      "var(--color-text)",
              margin:     "0 0 0.25rem",
            }}
          >
            {t("title")}
            {/* Photo count badge */}
            {!loading && photos.length > 0 && (
              <span
                style={{
                  marginLeft:      "0.5rem",
                  fontSize:        "0.72rem",
                  fontWeight:      600,
                  padding:         "0.15rem 0.5rem",
                  borderRadius:    "99px",
                  backgroundColor: "var(--color-primary-bg)",
                  color:           "var(--color-primary-text)",
                }}
              >
                {t("photoCount", { count: photos.length })}
              </span>
            )}
          </p>
          <p style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)", margin: 0 }}>
            {t("subtitle")}
          </p>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
        {/* Before/after pair */}
        {!atLimit && !pairOpen && (
          <button type="button" onClick={() => { setPairOpen(true); setGlobalError(""); }} disabled={uploading}
            style={{ ...actionBtn("var(--color-bg-elevated)"), color: "var(--color-primary-text)", border: "1.5px solid var(--color-primary)" }}>
            <Columns2 size={14} />
            {say("Πριν και μετά", "Before and after")}
          </button>
        )}

        {/* Upload button */}
        {!atLimit && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            style={{
              ...actionBtn(),
              opacity: uploading ? 0.7 : 1,
              cursor:  uploading ? "not-allowed" : "pointer",
            }}
          >
            {uploading
              ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} />
              : <Upload size={14} />
            }
            {uploading ? t("uploading") : t("uploadBtn")}
          </button>
        )}

        </div>

        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          style={{ display: "none" }}
          onChange={handleFileSelect}
        />
      </div>

      {pairOpen && !atLimit && (
        <BeforeAfterForm types={ALLOWED_TYPES} check={fileProblem} onClose={() => setPairOpen(false)}
          save={(before, after, caption) => addPhotos([before, after], caption || null)} />
      )}

      {/* ── Max photos notice ── */}
      {atLimit && (
        <div
          style={{
            display:         "flex",
            alignItems:      "center",
            gap:             "0.5rem",
            padding:         "0.625rem 0.875rem",
            backgroundColor: "color-mix(in srgb, var(--color-accent) 8%, transparent)",
            border:          "1px solid color-mix(in srgb, var(--color-accent) 35%, transparent)",
            borderRadius:    "8px",
            color:           "var(--color-warning-text)",
            fontSize:        "0.8125rem",
            marginBottom:    "1rem",
          }}
        >
          <AlertCircle size={14} style={{ flexShrink: 0 }} />
          {t("maxPhotos")}
        </div>
      )}

      {/* ── Global error banner ── */}
      {globalError && (
        <div
          style={{
            display:         "flex",
            alignItems:      "center",
            gap:             "0.5rem",
            padding:         "0.625rem 0.875rem",
            backgroundColor: "var(--color-danger-bg)",
            border:          "1px solid var(--color-danger-border)",
            borderRadius:    "8px",
            color:           "var(--color-danger-text)",
            fontSize:        "0.8125rem",
            marginBottom:    "1rem",
          }}
        >
          <AlertCircle size={14} style={{ flexShrink: 0 }} />
          {globalError}
          <button
            type="button"
            onClick={() => setGlobalError("")}
            style={{ marginLeft: "auto", ...ghostBtn("var(--color-danger-text)") }}
            aria-label="Dismiss"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* ── Loading state ── */}
      {loading ? (
        <div style={{ textAlign: "center", padding: "2.5rem 0" }}>
          <Loader2
            size={28}
            style={{ color: "var(--color-primary-text)", animation: "spin 1s linear infinite" }}
          />
        </div>

      ) : photos.length === 0 ? (

        /* ── Empty state ── */
        <div
          style={{
            textAlign:    "center",
            padding:      "2rem 1rem",
            color:        "var(--color-text-muted)",
          }}
        >
          <ImageIcon
            size={40}
            style={{
              margin:       "0 auto 0.75rem",
              display:      "block",
              color:        "var(--color-border)",
              strokeWidth:  1.5,
            }}
          />
          <p
            style={{
              fontWeight: 700,
              color:      "var(--color-text)",
              margin:     "0 0 0.375rem",
              fontSize:   "0.9375rem",
            }}
          >
            {t("empty")}
          </p>
          <p style={{ fontSize: "0.8125rem", margin: 0, lineHeight: 1.6 }}>
            {t("emptyHint")}
          </p>
        </div>

      ) : (

        /* ── Photo grid ── */
        <div
          style={{
            display:             "grid",
            // 2 cols on mobile, grows to 3-4 on wider screens
            gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
            gap:                 "0.75rem",
          }}
        >
          {photos.map((photo) => (
            <div key={photo.id}>
              {deleteId === photo.id ? (

                /* ── Delete confirmation card ── */
                <div
                  style={{
                    aspectRatio:     "1",
                    border:          "2px solid var(--color-danger-border)",
                    borderRadius:    "10px",
                    backgroundColor: "var(--color-danger-bg)",
                    display:         "flex",
                    flexDirection:   "column",
                    alignItems:      "center",
                    justifyContent:  "center",
                    padding:         "0.75rem",
                    gap:             "0.5rem",
                    textAlign:       "center",
                  }}
                >
                  <span
                    style={{
                      fontSize:   "0.75rem",
                      fontWeight: 600,
                      color:      "var(--color-danger-text)",
                      lineHeight: 1.3,
                    }}
                  >
                    {t("confirmDelete")}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDelete(photo.id)}
                    style={{
                      ...actionBtn("var(--color-danger-fill)"),
                      padding: "0.35rem 0.6rem",
                      fontSize: "0.75rem",
                    }}
                  >
                    <Trash2 size={11} />
                    {t("deleteBtn")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteId(null)}
                    style={{ ...ghostBtn(), fontSize: "0.75rem", padding: "0.25rem 0.4rem" }}
                  >
                    <X size={11} />
                    {t("cancelBtn")}
                  </button>
                </div>

              ) : (

                /* ── Photo card (thumbnail + caption + actions) ── */
                <div style={{ display: "flex", flexDirection: "column", gap: "0.375rem" }}>
                  {/* Thumbnail wrapper */}
                  <div
                    style={{
                      position:     "relative",
                      aspectRatio:  "1",
                      borderRadius: "10px",
                      overflow:     "hidden",
                      border:       "1.5px solid var(--color-border)",
                      cursor:       "default",
                    }}
                  >
                    {/* Image */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo.thumbnail_url ?? photo.photo_url}
                      alt={t("photoAlt")}
                      loading="lazy"
                      style={{
                        width:      "100%",
                        height:     "100%",
                        objectFit:  "cover",
                        display:    "block",
                      }}
                    />

                    {/* A pair shows its second photo on the right half */}
                    {photo.is_before_after && photo.after_photo_url && (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={photo.after_photo_url} alt="" loading="lazy"
                          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", clipPath: "inset(0 0 0 50%)" }} />
                        <span style={{ position: "absolute", left: "0.375rem", bottom: "0.375rem", padding: "0.125rem 0.5rem", borderRadius: "999px", backgroundColor: "var(--color-bg-elevated)", color: "var(--color-text)", fontSize: "0.72rem", fontWeight: 700 }}>
                          {say("Πριν / Μετά", "Before / After")}
                        </span>
                      </>
                    )}

                    {/* Delete button overlay — top-right */}
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteId(photo.id);
                        setEditCaptionId(null);
                      }}
                      aria-label={t("deleteBtn")}
                      style={{
                        position:        "absolute",
                        top:             "0.375rem",
                        right:           "0.375rem",
                        width:           "26px",
                        height:          "26px",
                        borderRadius:    "50%",
                        backgroundColor: "rgba(0,0,0,0.55)",
                        border:          "none",
                        cursor:          "pointer",
                        display:         "flex",
                        alignItems:      "center",
                        justifyContent:  "center",
                        color:           "#fff",
                        transition:      "background 0.15s",
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>

                  {/* Caption area */}
                  {editCaptionId === photo.id ? (
                    /* Editing caption */
                    <div style={{ display: "flex", gap: "0.25rem" }}>
                      <input
                        value={editCaptionValue}
                        onChange={(e) => setEditCaptionValue(e.target.value)}
                        onBlur={saveCaptionEdit}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") { e.preventDefault(); saveCaptionEdit(); }
                          if (e.key === "Escape") { setEditCaptionId(null); }
                        }}
                        maxLength={100}
                        autoFocus
                        placeholder={t("captionPlaceholder")}
                        style={{
                          flex:         "1",
                          fontSize:     "0.72rem",
                          padding:      "0.3rem 0.4rem",
                          border:       "1.5px solid var(--color-primary)",
                          borderRadius: "6px",
                          fontFamily:   "inherit",
                          outline:      "none",
                          color:        "var(--color-text)",
                          minWidth:     0,
                        }}
                      />
                      {captionSaving && (
                        <Loader2
                          size={13}
                          style={{
                            color:     "var(--color-primary-text)",
                            animation: "spin 1s linear infinite",
                            alignSelf: "center",
                            flexShrink: 0,
                          }}
                        />
                      )}
                    </div>
                  ) : (
                    /* Display caption (or placeholder) — click to edit */
                    <button
                      type="button"
                      onClick={() => startCaptionEdit(photo)}
                      style={{
                        background:   "none",
                        border:       "none",
                        cursor:       "text",
                        padding:      "0.25rem 0.1rem",
                        textAlign:    "left",
                        fontFamily:   "inherit",
                        fontSize:     "0.72rem",
                        color:        photo.caption
                          ? "var(--color-text)"
                          : "var(--color-text-muted)",
                        lineHeight:   1.3,
                        // Truncate long captions
                        overflow:     "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace:   "nowrap",
                        width:        "100%",
                      }}
                      title={photo.caption ?? t("captionPlaceholder")}
                    >
                      {photo.caption || t("captionPlaceholder")}
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Spinner keyframe */}
      <style>{`@keyframes spin { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }`}</style>
    </div>
  );
}
