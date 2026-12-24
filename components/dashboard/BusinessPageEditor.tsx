// =============================================================
// components/dashboard/BusinessPageEditor.tsx
// =============================================================
// Dashboard tab for creating / editing the professional's
// business page (PRD §15).
//
// SECTIONS
//   1. Basic info  — business_name, slug, about
//   2. Media       — cover photo (1200px banner), logo (400x400)
//   3. Team        — add / remove team members (name, role, photo)
//
// STORAGE
//   Bucket "business", path {userId}/{random}.jpg. The first folder must
//   be the user's own id, not the professional's: the storage rule refuses
//   anything else. Every picture gets a new name, so that browsers never
//   show an old one. Pictures are made smaller first (lib/shrink-photo.ts).
//
// SAVING
//   1. All new pictures. If one fails, nothing else is saved, the picture
//      stays picked, and the message names it.
//   2. business_pages: insert or update.
//   3. team_members: insert the new list, then delete the old one, so that
//      a failure half way never leaves an empty team.
// =============================================================

"use client";

import { useSay } from "@/lib/say";
import { IconText } from "@/components/ui/ServiceIcons";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Upload, X, Plus, Loader2, Check, AlertCircle, Users, Link2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { slugify } from "@/lib/slug";

// ── Types ─────────────────────────────────────────────────────

interface TeamMember {
  tempId:    string;
  name:      string;
  role:      string;
  photoUrl:  string | null;
  photoFile: File | null;    // pending upload
}

interface BusinessPageData {
  id:            string | null;
  businessName:  string;
  slug:          string;
  about:         string;
  coverUrl:      string | null;
  logoUrl:       string | null;
  teamMembers:   TeamMember[];
}

// ── Helpers ───────────────────────────────────────────────────

function tempId(): string {
  return Math.random().toString(36).slice(2, 10);
}

/** Types the bucket accepts and browsers can open; phones turn HEIC into JPEG for this list */
const PICTURE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_PICTURE   = 25 * 1024 * 1024; // as picked; far smaller after shrinkPhoto

// ── Component ─────────────────────────────────────────────────

export default function BusinessPageEditor({
  professionalId,
  userId,
}: {
  professionalId: string;
  userId:         string; // auth.uid(), the folder for the pictures
}) {
  const say = useSay();
  const supabase = useMemo(() => createClient(), []);

  const [data,    setData]    = useState<BusinessPageData>({
    id:           null,
    businessName: "",
    slug:         "",
    about:        "",
    coverUrl:     null,
    logoUrl:      null,
    teamMembers:  [],
  });

  const [coverFile,   setCoverFile]   = useState<File | null>(null);
  const [logoFile,    setLogoFile]    = useState<File | null>(null);
  const [coverPreview,  setCoverPreview]  = useState<string | null>(null);
  const [logoPreview,   setLogoPreview]   = useState<string | null>(null);

  const [loading,  setLoading]  = useState(true);
  const [saving,   setSaving]   = useState(false);
  const [saved,    setSaved]    = useState(false);
  const [error,    setError]    = useState("");
  const [loadFailed, setLoadFailed] = useState(false);

  const coverInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef  = useRef<HTMLInputElement>(null);

  // ── Load existing data ────────────────────────────────────
  const load = useCallback(async () => {
    setLoading(true);
    const { data: bp, error: pageError } = await supabase
      .from("business_pages")
      .select("id, business_name, slug, about, cover_url, logo_url")
      .eq("professional_id", professionalId)
      .maybeSingle();

    let teamError = null;
    let teamMembers: TeamMember[] = [];
    if (bp?.id) {
      const { data: tm, error } = await supabase
        .from("team_members")
        .select("id, name, role, photo_url, sort_order")
        .eq("business_page_id", bp.id)
        .order("sort_order");
      teamError = error;

      teamMembers = (tm ?? []).map((m) => ({
        tempId:    m.id,
        name:      m.name,
        role:      m.role ?? "",
        photoUrl:  m.photo_url ?? null,
        photoFile: null,
      }));
    }

    if (bp) {
      setData({
        id:           bp.id,
        businessName: bp.business_name,
        slug:         bp.slug ?? "",
        about:        bp.about ?? "",
        coverUrl:     bp.cover_url ?? null,
        logoUrl:      bp.logo_url ?? null,
        teamMembers,
      });
    }
    // Saving over a page we could not read would empty it
    setLoadFailed(Boolean(pageError || teamError));
    setLoading(false);
  }, [professionalId, supabase]);

  useEffect(() => { load(); }, [load]);

  // ── Slug auto-generate from business name ─────────────────
  function handleBusinessNameChange(name: string) {
    setData((d) => ({
      ...d,
      businessName: name,
      // Only auto-set slug if it hasn't been manually edited
      slug: d.slug === slugify(d.businessName) || d.slug === ""
        ? slugify(name)
        : d.slug,
    }));
  }

  // ── Picking a picture ────────────────────────────────────
  /** Says at once when a file cannot be used. Null (picker closed) keeps what was there. */
  function usable(file: File | null): file is File {
    if (!file) return false;
    const problem =
      !PICTURE_TYPES.includes(file.type) ? say("Η εικόνα πρέπει να είναι JPG, PNG ή WebP.", "The picture must be JPG, PNG or WebP.")
      : file.size > MAX_PICTURE          ? say("Η εικόνα πρέπει να είναι έως 25 MB.", "The picture must be 25 MB or less.")
      : "";
    setSaved(false);
    setError(problem);
    return problem === "";
  }

  function handleCoverChange(file: File | null) {
    if (!usable(file)) return;
    setCoverFile(file);
    setCoverPreview(URL.createObjectURL(file));
  }

  function handleLogoChange(file: File | null) {
    if (!usable(file)) return;
    setLogoFile(file);
    setLogoPreview(URL.createObjectURL(file));
  }

  // ── Team member helpers ───────────────────────────────────
  function addMember() {
    setData((d) => ({
      ...d,
      teamMembers: [
        ...d.teamMembers,
        { tempId: tempId(), name: "", role: "", photoUrl: null, photoFile: null },
      ],
    }));
  }

  function updateMember(tid: string, patch: Partial<TeamMember>) {
    setData((d) => ({
      ...d,
      teamMembers: d.teamMembers.map((m) => m.tempId === tid ? { ...m, ...patch } : m),
    }));
  }

  function removeMember(tid: string) {
    setData((d) => ({
      ...d,
      teamMembers: d.teamMembers.filter((m) => m.tempId !== tid),
    }));
  }

  // ── Upload helper ─────────────────────────────────────────
  async function uploadPicture(file: File): Promise<string> {
    const bucket = supabase.storage.from("business");
    const path   = `${userId}/${crypto.randomUUID()}.jpg`;
    const { error } = await bucket.upload(path, await shrinkPhoto(file), { contentType: "image/jpeg" });
    if (error) throw error;
    return bucket.getPublicUrl(path).data.publicUrl;
  }

  // ── Save ──────────────────────────────────────────────────
  async function handleSave() {
    const slug = slugify(data.slug) || slugify(data.businessName);
    setSaved(false);
    if (!slug) {
      setError(say("Γράψε μια διεύθυνση για τη σελίδα, με λατινικά γράμματα ή αριθμούς.", "Write an address for the page, with letters or numbers."));
      return;
    }
    setError("");
    setSaving(true);
    try {
      // ── 1. Pictures ─────────────────────────────────────
      const team   = data.teamMembers.filter((m) => m.name.trim());
      const failed: string[] = [];
      const upload = async (file: File | null, current: string | null, name: string) => {
        if (!file) return current;
        try {
          return await uploadPicture(file);
        } catch (err) {
          console.error("[BusinessPageEditor] upload:", err);
          failed.push(name);
          return current;
        }
      };
      const [coverUrl, logoUrl, ...photos] = await Promise.all([
        upload(coverFile, data.coverUrl, say("εξώφυλλο", "cover")),
        upload(logoFile,  data.logoUrl,  say("λογότυπο", "logo")),
        ...team.map((m) => upload(m.photoFile, m.photoUrl, m.name.trim())),
      ]);
      if (failed.length > 0) {
        setError(say(
          `Δεν ανέβηκε: ${failed.join(", ")}. Δεν αποθηκεύτηκε τίποτα. Δοκίμασε ξανά ή διάλεξε άλλη εικόνα.`,
          `Not uploaded: ${failed.join(", ")}. Nothing was saved. Try again or choose another picture.`,
        ));
        return;
      }

      // ── 2. The page ─────────────────────────────────────
      const page = {
        professional_id: professionalId,
        business_name:   data.businessName.trim(),
        slug,
        about:           data.about.trim() || null,
        cover_url:       coverUrl,
        logo_url:        logoUrl,
        updated_at:      new Date().toISOString(),
      };
      const table = supabase.from("business_pages");
      const { data: row, error: pageError } = await (data.id ? table.update(page).eq("id", data.id) : table.insert(page))
        .select("id")
        .single();
      if (pageError?.code === "23505") {
        setError(say("Αυτή η διεύθυνση χρησιμοποιείται ήδη. Διάλεξε άλλη.", "This address is already taken. Choose another one."));
        return;
      }
      if (pageError) throw pageError;
      // Known from here on, so that a second try after a failure updates the page
      setData((d) => ({ ...d, id: row.id, slug, coverUrl, logoUrl }));
      setCoverFile(null);
      setLogoFile(null);

      // ── 3. The team ─────────────────────────────────────
      const { data: before, error: readError } = await supabase.from("team_members").select("id").eq("business_page_id", row.id);
      if (readError) throw readError;
      if (team.length > 0) {
        const { error } = await supabase.from("team_members").insert(team.map((m, i) => ({
          business_page_id: row.id,
          name:             m.name.trim(),
          role:             m.role.trim() || null,
          photo_url:        photos[i],
          sort_order:       i,
        })));
        if (error) throw error;
      }
      if (before.length > 0) {
        const { error } = await supabase.from("team_members").delete().in("id", before.map((m) => m.id));
        if (error) throw error;
      }
      setData((d) => ({ ...d, teamMembers: team.map((m, i) => ({ ...m, photoUrl: photos[i], photoFile: null })) }));
      setSaved(true);
    } catch (err) {
      console.error("[BusinessPageEditor] save:", err);
      setError(say("Δεν αποθηκεύτηκαν όλα. Δοκίμασε ξανά.", "Not everything was saved. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  // ── Loading skeleton ──────────────────────────────────────
  if (loading) {
    return (
      <div style={{ display: "flex", justifyContent: "center", padding: "3rem" }}>
        <Loader2 size={28} style={{ color: "var(--color-primary-text)", animation: "spin 1s linear infinite" }} />
      </div>
    );
  }

  if (loadFailed) {
    return (
      <p role="alert" style={{ color: "var(--color-danger-text)", fontSize: "0.9375rem" }}>
        {say("Δεν μπορέσαμε να φορτώσουμε τη σελίδα σου.", "We could not load your page.")}{" "}
        <button type="button" onClick={load} style={{ background: "none", border: "none", padding: 0, font: "inherit", fontWeight: 700, color: "var(--color-primary-text)", cursor: "pointer" }}>
          {say("Δοκίμασε ξανά", "Try again")}
        </button>
      </p>
    );
  }

  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.trustia.gr";
  const publicUrl = data.id && data.slug ? `${baseUrl}/business/${data.slug}` : null;

  // ── Render ────────────────────────────────────────────────
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>

      {/* ── Intro (the page above already carries the title) ── */}
      <div>
        <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", margin: 0 }}>
          {say("Δημιούργησε μια αναλυτική σελίδα για την επιχείρησή σου με εξώφυλλο, λογότυπο και ομάδα.", "Build a full page for your business, with a cover, a logo and your team.")}
        </p>
        {publicUrl && (
          <a href={publicUrl} target="_blank" rel="noopener noreferrer"
            style={{ fontSize: "0.8rem", color: "var(--color-primary-text)", marginTop: "0.25rem", display: "inline-block", textDecoration: "none", overflowWrap: "anywhere" }}>
            <IconText icon={Link2} size={14}>{publicUrl}</IconText>
          </a>
        )}
      </div>

      {/* ── Section 1: Basic info ── */}
      <div style={{ backgroundColor: "var(--color-bg-elevated)", border: "1.5px solid var(--color-border)", borderRadius: "14px", padding: "1.5rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
        <h3 style={{ fontWeight: 700, fontSize: "0.9375rem", color: "var(--color-text)", margin: 0 }}>{say("Βασικά στοιχεία", "Basics")}</h3>

        {/* Business name */}
        <div>
          <label style={{ display: "block", fontWeight: 600, fontSize: "0.875rem", color: "var(--color-text)", marginBottom: "0.375rem" }}>
            {say("Όνομα επιχείρησης", "Business name")} <span style={{ color: "var(--color-danger-text)" }}>*</span>
          </label>
          <input
            type="text"
            value={data.businessName}
            onChange={(e) => handleBusinessNameChange(e.target.value)}
            placeholder={say("π.χ. Κομμωτήριο Αθηνά", "e.g. Athena Hair Salon")}
            maxLength={100}
            style={{
              width: "100%", padding: "0.625rem 0.875rem",
              border: "1.5px solid var(--color-border)", borderRadius: "8px",
              fontSize: "0.9375rem", fontFamily: "inherit", outline: "none",
              color: "var(--color-text)", boxSizing: "border-box",
            }}
          />
        </div>

        {/* Slug */}
        <div>
          <label style={{ display: "block", fontWeight: 600, fontSize: "0.875rem", color: "var(--color-text)", marginBottom: "0.375rem" }}>
            {say("Διεύθυνση σελίδας", "Page address")}
          </label>
          <div style={{ display: "flex", alignItems: "center", border: "1.5px solid var(--color-border)", borderRadius: "8px", overflow: "hidden" }}>
            <span style={{ padding: "0.625rem 0.75rem", backgroundColor: "var(--color-bg-light)", color: "var(--color-text-muted)", fontSize: "0.8rem", borderRight: "1px solid var(--color-border)", whiteSpace: "nowrap" }}>
              trustia.gr/business/
            </span>
            <input
              type="text"
              value={data.slug}
              onChange={(e) => { setData((d) => ({ ...d, slug: e.target.value })); }}
              onBlur={() => setData((d) => ({ ...d, slug: slugify(d.slug) }))}
              placeholder="kommotirio-athina"
              maxLength={80}
              style={{ flex: 1, padding: "0.625rem 0.75rem", border: "none", outline: "none", fontSize: "0.9rem", fontFamily: "inherit", color: "var(--color-text)" }}
            />
          </div>
        </div>

        {/* About */}
        <div>
          <label style={{ display: "block", fontWeight: 600, fontSize: "0.875rem", color: "var(--color-text)", marginBottom: "0.375rem" }}>
            {say("Περιγραφή επιχείρησης", "About the business")}
          </label>
          <textarea
            value={data.about}
            onChange={(e) => setData((d) => ({ ...d, about: e.target.value }))}
            rows={5}
            placeholder={say("Παρουσίασε την επιχείρησή σου, τις υπηρεσίες σου, την εμπειρία σου…", "Introduce your business, your services and your experience…")}
            maxLength={2000}
            style={{
              width: "100%", padding: "0.75rem",
              border: "1.5px solid var(--color-border)", borderRadius: "8px",
              fontSize: "0.9375rem", fontFamily: "inherit", lineHeight: 1.6,
              resize: "vertical", outline: "none", color: "var(--color-text)",
              boxSizing: "border-box",
            }}
          />
          <p style={{ textAlign: "right", fontSize: "0.75rem", color: "var(--color-text-muted)", margin: "0.2rem 0 0" }}>
            {data.about.length} / 2000
          </p>
        </div>
      </div>

      {/* ── Section 2: Media ── */}
      <div style={{ backgroundColor: "var(--color-bg-elevated)", border: "1.5px solid var(--color-border)", borderRadius: "14px", padding: "1.5rem", display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        <h3 style={{ fontWeight: 700, fontSize: "0.9375rem", color: "var(--color-text)", margin: 0 }}>{say("Εικόνες", "Pictures")}</h3>

        {/* Cover photo */}
        <div>
          <label style={{ display: "block", fontWeight: 600, fontSize: "0.875rem", color: "var(--color-text)", marginBottom: "0.5rem" }}>
            {say("Εξώφυλλο", "Cover")} <span style={{ fontWeight: 400, color: "var(--color-text-muted)" }}>(1200 × 400 px)</span>
          </label>
          <div
            onClick={() => coverInputRef.current?.click()}
            style={{
              width: "100%", height: "140px", borderRadius: "10px",
              border: "2px dashed var(--color-border)",
              backgroundImage: (coverPreview ?? data.coverUrl) ? `url(${coverPreview ?? data.coverUrl})` : undefined,
              backgroundSize: "cover", backgroundPosition: "center",
              display: "flex", alignItems: "center", justifyContent: "center",
              cursor: "pointer", overflow: "hidden", position: "relative",
              backgroundColor: "var(--color-bg-light)",
            }}
          >
            {!(coverPreview ?? data.coverUrl) && (
              <div style={{ textAlign: "center", color: "var(--color-text-muted)" }}>
                <Upload size={24} style={{ margin: "0 auto 0.375rem" }} />
                <p style={{ fontSize: "0.8rem", margin: 0 }}>{say("Κλικ για ανέβασμα", "Click to upload")}</p>
              </div>
            )}
            {(coverPreview ?? data.coverUrl) && (
              <div style={{ position: "absolute", inset: 0, backgroundColor: "rgba(0,0,0,0.3)", display: "flex", alignItems: "center", justifyContent: "center", opacity: 0, transition: "opacity 0.15s" }}
                onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.opacity = "1"; }}
                onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.opacity = "0"; }}
              >
                <Upload size={20} style={{ color: "#fff" }} />
              </div>
            )}
          </div>
          <input ref={coverInputRef} type="file" accept={PICTURE_TYPES.join(",")} style={{ display: "none" }}
            onChange={(e) => handleCoverChange(e.target.files?.[0] ?? null)} />
        </div>

        {/* Logo */}
        <div>
          <label style={{ display: "block", fontWeight: 600, fontSize: "0.875rem", color: "var(--color-text)", marginBottom: "0.5rem" }}>
            {say("Λογότυπο", "Logo")} <span style={{ fontWeight: 400, color: "var(--color-text-muted)" }}>(400 × 400 px)</span>
          </label>
          <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
            <div
              onClick={() => logoInputRef.current?.click()}
              style={{
                width: "80px", height: "80px", borderRadius: "12px",
                border: "2px dashed var(--color-border)",
                backgroundImage: (logoPreview ?? data.logoUrl) ? `url(${logoPreview ?? data.logoUrl})` : undefined,
                backgroundSize: "cover", backgroundPosition: "center",
                display: "flex", alignItems: "center", justifyContent: "center",
                cursor: "pointer", flexShrink: 0, backgroundColor: "var(--color-bg-light)",
              }}
            >
              {!(logoPreview ?? data.logoUrl) && <Upload size={18} style={{ color: "var(--color-text-muted)" }} />}
            </div>
            <p style={{ fontSize: "0.8rem", color: "var(--color-text-muted)", margin: 0, lineHeight: 1.5 }}>
              {say("Τετράγωνη εικόνα.", "A square picture.")}<br />{say("Εμφανίζεται δίπλα στο όνομα της επιχείρησης.", "Shown next to the business name.")}
            </p>
          </div>
          <input ref={logoInputRef} type="file" accept={PICTURE_TYPES.join(",")} style={{ display: "none" }}
            onChange={(e) => handleLogoChange(e.target.files?.[0] ?? null)} />
        </div>
      </div>

      {/* ── Section 3: Team members ── */}
      <div style={{ backgroundColor: "var(--color-bg-elevated)", border: "1.5px solid var(--color-border)", borderRadius: "14px", padding: "1.5rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h3 style={{ fontWeight: 700, fontSize: "0.9375rem", color: "var(--color-text)", margin: 0, display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Users size={16} style={{ color: "var(--color-primary-text)" }} />
            {say("Ομάδα", "Team")}
          </h3>
          <button
            type="button"
            onClick={addMember}
            style={{
              display: "inline-flex", alignItems: "center", gap: "0.375rem",
              padding: "0.4rem 0.875rem",
              backgroundColor: "var(--color-primary-bg)", color: "var(--color-primary-text)",
              border: "1px solid var(--color-primary)", borderRadius: "8px",
              fontSize: "0.8125rem", fontWeight: 600, fontFamily: "inherit", cursor: "pointer",
            }}
          >
            <Plus size={14} /> {say("Προσθήκη μέλους", "Add member")}
          </button>
        </div>

        {data.teamMembers.length === 0 && (
          <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", margin: 0 }}>
            {say("Δεν έχεις προσθέσει μέλη ομάδας ακόμα.", "No team members yet.")}
          </p>
        )}

        {data.teamMembers.map((member) => (
          <TeamMemberRow
            key={member.tempId}
            member={member}
            onChange={(patch) => updateMember(member.tempId, patch)}
            onRemove={() => removeMember(member.tempId)}
            usable={usable}
          />
        ))}
      </div>

      {/* ── Save bar: always in view, because its message is about any part of the form ── */}
      <style>{`
        .biz-save { position: sticky; bottom: 0; z-index: 5; display: flex; align-items: center; justify-content: flex-end; gap: 0.75rem 1rem; flex-wrap: wrap; padding: 0.75rem 1rem; background: var(--color-bg-elevated); border: 1.5px solid var(--color-border); border-radius: 14px; box-shadow: 0 -6px 18px rgba(0,0,0,0.06); }
        .biz-save p { flex: 1 1 14rem; display: flex; align-items: center; gap: 0.5rem; margin: 0; font-size: 0.875rem; font-weight: 600; line-height: 1.45; }
        .biz-save svg { flex-shrink: 0; }
        .biz-save button { display: inline-flex; align-items: center; justify-content: center; gap: 0.375rem; min-height: 44px; padding: 0 1.5rem; background: var(--color-primary-fill); color: #fff; border: none; border-radius: 10px; font: inherit; font-size: 0.9375rem; font-weight: 700; cursor: pointer; }
        .biz-save button:disabled { background: var(--color-border); color: var(--color-text-muted); cursor: default; }
        @media (max-width: 768px) { .biz-save { bottom: 64px; } .biz-save button { flex: 1 1 100%; } }
      `}</style>
      <div className="biz-save">
        {saved && <p role="status" style={{ color: "var(--color-success-text)" }}><Check size={16} /> {say("Αποθηκεύτηκε!", "Saved!")}</p>}
        {error && <p role="alert" style={{ color: "var(--color-danger-text)" }}><AlertCircle size={16} /> {error}</p>}
        <button type="button" onClick={handleSave} disabled={saving || !data.businessName.trim()}>
          {saving ? <Loader2 size={15} style={{ animation: "spin 1s linear infinite" }} /> : <Check size={15} />}
          {saving ? say("Αποθήκευση…", "Saving…") : say("Αποθήκευση", "Save")}
        </button>
      </div>

    </div>
  );
}

// ── TeamMemberRow sub-component ────────────────────────────────

function TeamMemberRow({
  member,
  onChange,
  onRemove,
  usable,
}: {
  member:   TeamMember;
  onChange: (patch: Partial<TeamMember>) => void;
  onRemove: () => void;
  /** Checks a picked file and shows what is wrong with it */
  usable:   (file: File | null) => file is File;
}) {
  const say = useSay();
  const photoRef = useRef<HTMLInputElement>(null);
  const picked   = useMemo(() => (member.photoFile ? URL.createObjectURL(member.photoFile) : null), [member.photoFile]);
  const preview  = picked ?? member.photoUrl;

  return (
    <div style={{
      display: "flex", alignItems: "center", gap: "0.875rem",
      padding: "0.875rem", border: "1.5px solid var(--color-border)",
      borderRadius: "10px", backgroundColor: "var(--color-bg-light)",
    }}>
      {/* Photo */}
      <div
        onClick={() => photoRef.current?.click()}
        style={{
          width: "48px", height: "48px", borderRadius: "50%",
          backgroundImage: preview ? `url(${preview})` : undefined,
          backgroundSize: "cover", backgroundPosition: "center",
          border: "2px dashed var(--color-border)", cursor: "pointer",
          flexShrink: 0, display: "flex", alignItems: "center",
          justifyContent: "center", backgroundColor: "var(--color-bg-elevated)",
        }}
      >
        {!preview && <Upload size={14} style={{ color: "var(--color-text-muted)" }} />}
      </div>
      <input ref={photoRef} type="file" accept={PICTURE_TYPES.join(",")} style={{ display: "none" }}
        onChange={(e) => { const file = e.target.files?.[0] ?? null; if (usable(file)) onChange({ photoFile: file }); }} />

      {/* Fields */}
      <div style={{ flex: 1, display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
        <input
          type="text"
          value={member.name}
          onChange={(e) => onChange({ name: e.target.value })}
          placeholder={say("Όνομα", "Name")}
          maxLength={60}
          style={{ flex: "1 1 120px", padding: "0.5rem 0.625rem", border: "1.5px solid var(--color-border)", borderRadius: "7px", fontSize: "0.875rem", fontFamily: "inherit", outline: "none", color: "var(--color-text)" }}
        />
        <input
          type="text"
          value={member.role}
          onChange={(e) => onChange({ role: e.target.value })}
          placeholder={say("Ρόλος (π.χ. Κομμωτής)", "Role (e.g. Hairdresser)")}
          maxLength={60}
          style={{ flex: "1 1 140px", padding: "0.5rem 0.625rem", border: "1.5px solid var(--color-border)", borderRadius: "7px", fontSize: "0.875rem", fontFamily: "inherit", outline: "none", color: "var(--color-text)" }}
        />
      </div>

      {/* Remove */}
      <button
        type="button"
        onClick={onRemove}
        style={{ background: "none", border: "none", cursor: "pointer", padding: "0.25rem", color: "var(--color-text-muted)", flexShrink: 0 }}
      >
        <X size={16} />
      </button>
    </div>
  );
}
