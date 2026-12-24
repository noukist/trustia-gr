// =============================================================
// components/admin/AnnouncementsTab.tsx
// =============================================================
// Admin tab: manage announcement bar messages.
//
// Simple model: create → live immediately, edit in place, delete → gone.
// No scheduling, no active toggle.
// =============================================================

"use client";

import { IconText } from "@/components/ui/ServiceIcons";
import React, { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatter } from "@/lib/format";
import { Plus, Trash2, Pencil, Megaphone, Link2 } from "lucide-react";

// ── Types ──────────────────────────────────────────────────────
interface Announcement {
  id:         string;
  text_el:    string;
  text_en:    string | null;
  link_url:   string | null;
  created_at: string;
}

interface AnnouncementsTabProps {
  announcements: Announcement[];
}

const EMPTY_FORM = { text_el: "", text_en: "", link_url: "" };

// ── Component ──────────────────────────────────────────────────
export default function AnnouncementsTab({ announcements: initial }: AnnouncementsTabProps) {
  const [items, setItems]       = useState<Announcement[]>(initial);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm]         = useState(EMPTY_FORM);
  const [editing, setEditing]   = useState<string | null>(null); // id being edited; null = new one
  const [saving, setSaving]     = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError]       = useState<string | null>(null);

  const supabase = createClient();

  function closeForm() {
    setShowForm(false);
    setEditing(null);
    setForm(EMPTY_FORM);
    setError(null);
  }

  function openForm(a: Announcement | null) {
    setEditing(a?.id ?? null);
    setForm(a ? { text_el: a.text_el, text_en: a.text_en ?? "", link_url: a.link_url ?? "" } : EMPTY_FORM);
    setError(null);
    setShowForm(true);
  }

  // ── Create or update ──────────────────────────────────────────────────
  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form.text_el.trim()) return;

    setSaving(true);
    setError(null);

    const payload = {
      text_el:  form.text_el.trim(),
      text_en:  form.text_en.trim() || null,
      link_url: form.link_url.trim() || null,
    };

    const table = supabase.from("announcements");
    const { data, error: err } = await (editing
      ? table.update(payload).eq("id", editing)
      : table.insert({ ...payload, active: true })
    ).select().single();

    if (err) {
      setError("Δεν αποθηκεύτηκε. Δοκίμασε ξανά.");
    } else {
      const saved = data as Announcement;
      setItems((prev) => editing ? prev.map((a) => (a.id === saved.id ? saved : a)) : [saved, ...prev]);
      closeForm();
    }

    setSaving(false);
  }

  // ── Delete ──────────────────────────────────────────────────
  async function handleDelete(id: string) {
    if (!confirm("Να διαγραφεί η ανακοίνωση;")) return;

    setDeleting(id);
    const snapshot = items;
    setItems((prev) => prev.filter((a) => a.id !== id));

    const { error: err } = await supabase
      .from("announcements")
      .delete()
      .eq("id", id);

    if (err) {
      setItems(snapshot);
      setError("Δεν διαγράφηκε. Δοκίμασε ξανά.");
    }

    setDeleting(null);
  }

  return (
    <div>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1.5rem", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <h2 style={{ fontSize: "1.25rem", fontWeight: 800, color: "var(--color-text)", margin: "0 0 0.25rem" }}>
            Ανακοινώσεις
          </h2>
          <p style={{ color: "var(--color-text-muted)", fontSize: "0.875rem", margin: 0 }}>
            Μια γραμμή στην κορυφή κάθε σελίδας του site.
          </p>
        </div>
        <button
          type="button"
          onClick={() => (showForm && !editing ? closeForm() : openForm(null))}
          style={{
            display:         "flex",
            alignItems:      "center",
            gap:             "0.4rem",
            padding:         "0.5rem 1rem",
            backgroundColor: "var(--color-primary-fill)",
            color:           "#fff",
            border:          "none",
            borderRadius:    "10px",
            fontFamily:      "inherit",
            fontSize:        "0.875rem",
            fontWeight:      700,
            cursor:          "pointer",
          }}
        >
          <Plus size={16} />
          Νέα ανακοίνωση
        </button>
      </div>

      {/* Create form */}
      {showForm && (
        <form
          onSubmit={handleSave}
          style={{
            backgroundColor: "var(--color-bg-elevated)",
            border:          "1.5px solid var(--color-primary)",
            borderRadius:    "14px",
            padding:         "1.5rem",
            marginBottom:    "1.25rem",
          }}
        >
          <h3 style={{ margin: "0 0 1rem", fontSize: "1rem", fontWeight: 700, color: "var(--color-text)" }}>
            {editing ? "Αλλαγή ανακοίνωσης" : "Νέα ανακοίνωση"}
          </h3>

          {/* Greek text (required) */}
          <div style={{ marginBottom: "0.875rem" }}>
            <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: "var(--color-text-muted)", marginBottom: "0.3rem" }}>
              Κείμενο στα ελληνικά *
            </label>
            <input
              type="text"
              required
              maxLength={200}
              value={form.text_el}
              onChange={(e) => setForm((f) => ({ ...f, text_el: e.target.value }))}
              placeholder="π.χ. Τώρα θα βρεις και φωτογράφους"
              style={{
                width:        "100%",
                boxSizing:    "border-box",
                padding:      "0.6rem 0.875rem",
                border:       "1.5px solid var(--color-border)",
                borderRadius: "8px",
                fontSize:     "0.9rem",
                fontFamily:   "inherit",
                outline:      "none",
              }}
            />
          </div>

          {/* English text */}
          <div style={{ marginBottom: "0.875rem" }}>
            <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: "var(--color-text-muted)", marginBottom: "0.3rem" }}>
              Κείμενο στα αγγλικά
            </label>
            <input
              type="text"
              maxLength={200}
              value={form.text_en}
              onChange={(e) => setForm((f) => ({ ...f, text_en: e.target.value }))}
              placeholder="e.g. New category available!"
              style={{
                width:        "100%",
                boxSizing:    "border-box",
                padding:      "0.6rem 0.875rem",
                border:       "1.5px solid var(--color-border)",
                borderRadius: "8px",
                fontSize:     "0.9rem",
                fontFamily:   "inherit",
                outline:      "none",
              }}
            />
          </div>

          {/* Link URL */}
          <div style={{ marginBottom: "1rem" }}>
            <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: "var(--color-text-muted)", marginBottom: "0.3rem" }}>
              Σύνδεσμος (προαιρετικό)
            </label>
            <input
              type="url"
              value={form.link_url}
              onChange={(e) => setForm((f) => ({ ...f, link_url: e.target.value }))}
              placeholder="https://..."
              style={{
                width:        "100%",
                boxSizing:    "border-box",
                padding:      "0.6rem 0.875rem",
                border:       "1.5px solid var(--color-border)",
                borderRadius: "8px",
                fontSize:     "0.9rem",
                fontFamily:   "inherit",
                outline:      "none",
              }}
            />
          </div>

          {error && (
            <p style={{ color: "var(--color-danger-text)", fontSize: "0.85rem", margin: "0 0 0.75rem" }}>
              {error}
            </p>
          )}

          <div style={{ display: "flex", gap: "0.625rem" }}>
            <button
              type="submit"
              disabled={saving || !form.text_el.trim()}
              style={{
                padding:         "0.55rem 1.25rem",
                backgroundColor: "var(--color-primary-fill)",
                color:           "#fff",
                border:          "none",
                borderRadius:    "8px",
                fontFamily:      "inherit",
                fontSize:        "0.875rem",
                fontWeight:      700,
                cursor:          saving ? "not-allowed" : "pointer",
                opacity:         saving ? 0.65 : 1,
              }}
            >
              {saving ? "Αποθήκευση…" : editing ? "Αποθήκευση" : "Δημιουργία"}
            </button>
            <button
              type="button"
              onClick={closeForm}
              style={{
                padding:         "0.55rem 1.25rem",
                backgroundColor: "transparent",
                color:           "var(--color-text-muted)",
                border:          "1.5px solid var(--color-border)",
                borderRadius:    "8px",
                fontFamily:      "inherit",
                fontSize:        "0.875rem",
                fontWeight:      600,
                cursor:          "pointer",
              }}
            >
              Ακύρωση
            </button>
          </div>
        </form>
      )}

      {/* Error banner (outside form, for delete errors) */}
      {error && !showForm && (
        <p style={{ color: "var(--color-danger-text)", fontSize: "0.85rem", marginBottom: "0.75rem" }}>
          {error}
        </p>
      )}

      {/* Announcements list */}
      {items.length === 0 ? (
        <div
          style={{
            backgroundColor: "var(--color-bg-elevated)",
            border:          "1.5px solid var(--color-border)",
            borderRadius:    "16px",
            padding:         "3rem",
            textAlign:       "center",
            color:           "var(--color-text-muted)",
          }}
        >
          <Megaphone size={32} style={{ margin: "0 auto 0.75rem", opacity: 0.35 }} />
          <p style={{ margin: 0, fontWeight: 600 }}>Καμία ανακοίνωση ακόμα.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {items.map((a) => (
            <div
              key={a.id}
              style={{
                backgroundColor: "var(--color-bg-elevated)",
                border:          "1.5px solid var(--color-primary)",
                borderRadius:    "14px",
                padding:         "1.125rem 1.25rem",
                display:         "flex",
                alignItems:      "flex-start",
                gap:             "1rem",
                flexWrap:        "wrap",
              }}
            >
              {/* Content */}
              <div style={{ flex: 1, minWidth: "200px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.25rem" }}>
                  <span style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--color-text)" }}>
                    {a.text_el}
                  </span>
                  <span style={{ padding: "0.15rem 0.5rem", borderRadius: "99px", backgroundColor: "var(--color-success-bg)", color: "var(--color-success-text)", fontSize: "0.7rem", fontWeight: 700 }}>
                    Ενεργή
                  </span>
                </div>
                {a.text_en && (
                  <p style={{ margin: "0 0 0.25rem", fontSize: "0.8rem", color: "var(--color-text-muted)" }}>
                    EN: {a.text_en}
                  </p>
                )}
                {a.link_url && (
                  <p style={{ margin: "0 0 0.25rem", fontSize: "0.775rem", color: "var(--color-primary-text)" }}>
                    <IconText icon={Link2} size={13}>{a.link_url}</IconText>
                  </p>
                )}
                <p style={{ margin: 0, fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                  {formatter(false).short(a.created_at)}
                </p>
              </div>

              {/* Edit action */}
              <button
                type="button"
                onClick={() => openForm(a)}
                title="Αλλαγή ανακοίνωσης"
                aria-label="Αλλαγή ανακοίνωσης"
                style={{
                  display: "flex", alignItems: "center", justifyContent: "center", width: "34px", height: "34px", flexShrink: 0,
                  border: "1.5px solid var(--color-border)", borderRadius: "8px", backgroundColor: "transparent",
                  color: "var(--color-primary-text)", cursor: "pointer",
                }}
              >
                <Pencil size={15} />
              </button>

              {/* Delete action */}
              <button
                type="button"
                onClick={() => handleDelete(a.id)}
                disabled={deleting === a.id}
                title="Διαγραφή"
                style={{
                  display:         "flex",
                  alignItems:      "center",
                  justifyContent:  "center",
                  width:           "34px",
                  height:          "34px",
                  flexShrink:      0,
                  border:          "1.5px solid var(--color-danger-border)",
                  borderRadius:    "8px",
                  backgroundColor: "transparent",
                  color:           "var(--color-danger-text)",
                  cursor:          deleting === a.id ? "not-allowed" : "pointer",
                  opacity:         deleting === a.id ? 0.5 : 1,
                }}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
