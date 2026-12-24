// =============================================================
// components/admin/StaffTab.tsx
// =============================================================
// Admin tab "Προσωπικό" (Global admin only): who works on Trustia, in
// which group, and what each group may do and where.
//
// One place ("πού ισχύει") per group. The database can hold a different
// place for each permission, but one per group is what people can keep
// in their head; someone who needs two joins two groups.
// =============================================================

"use client";

import { useRef, useState } from "react";
import { Copy, Pencil, Plus, UserPlus, X } from "lucide-react";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import ConfirmButton from "@/components/admin/ConfirmButton";
import { addMember, cancelInvitation, deleteGroup, removeMember, saveGroup, type AddedAs } from "@/app/actions/staff";
import { PERMISSIONS, groupLabel, type Grant, type PermissionId } from "@/lib/access/permissions";
import { normalize } from "@/lib/location";
import { TIER_NAME, TIER_ORDER } from "@/lib/categories";

export interface StaffGroup { id: string; name: string; description: string; isSystem: boolean; grants: Grant[] }
export interface StaffMember { userId: string; email: string; name: string | null; groupIds: string[] }
export interface StaffInvitation { id: string; email: string; groupId: string; expiresAt: string }
export interface StaffOverview { groups: StaffGroup[]; members: StaffMember[]; invitations: StaffInvitation[] }
type CategoryName = { id: string; name_el: string; tier: string };

/** A group while it is being edited */
interface Draft {
  id:          string | null;
  name:        string;
  description: string;
  chosen:      PermissionId[];
  everywhere:  boolean;
  tiers:       string[];
  categories:  string[];
}
const EMPTY: Draft = { id: null, name: "", description: "", chosen: [], everywhere: true, tiers: [], categories: [] };

const toggle = <T,>(list: T[], item: T): T[] => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
/** Brought along by another choice, so it cannot be left out */
const neededBy = (chosen: PermissionId[], id: PermissionId) => PERMISSIONS.find((p) => p.needs === id && chosen.includes(p.id));

function toDraft(g: StaffGroup): Draft {
  const places = g.grants.filter((x) => x.scopeType !== "all");
  const ids    = (type: Grant["scopeType"]) => [...new Set(places.filter((x) => x.scopeType === type).map((x) => x.scopeId))];
  return {
    id: g.id, name: g.name, description: g.description,
    chosen:     PERMISSIONS.filter((p) => g.grants.some((x) => x.permission === p.id)).map((p) => p.id),
    everywhere: places.length === 0,
    tiers:      ids("tier"),
    categories: ids("category"),
  };
}

function toGrants(d: Draft): Grant[] {
  return PERMISSIONS.filter((p) => d.chosen.includes(p.id) || neededBy(d.chosen, p.id)).flatMap((p): Grant[] =>
    !p.scoped || d.everywhere
      ? [{ permission: p.id, scopeType: "all", scopeId: "" }]
      : [...d.tiers.map((scopeId): Grant => ({ permission: p.id, scopeType: "tier", scopeId })),
         ...(p.tierOnly ? [] : d.categories).map((scopeId): Grant => ({ permission: p.id, scopeType: "category", scopeId }))]);
}

export default function StaffTab({ data, categories, me }: {
  data:       StaffOverview;
  categories: CategoryName[];
  /** User id of whoever is looking */
  me:         string;
}) {
  const { groups, members, invitations } = data;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [find,  setFind]  = useState("");
  const [busy,  setBusy]  = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const [email,    setEmail]    = useState("");
  const [groupId,  setGroupId]  = useState("");
  const [adding,   setAdding]   = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [added,    setAdded]    = useState<{ email: string; group: string; as: AddedAs } | null>(null);
  const [copied,   setCopied]   = useState(false);
  const form = useRef<HTMLFormElement>(null);

  const group     = (id: string) => groups.find((g) => g.id === id);
  const labelOf   = (id: string) => groupLabel(group(id)?.name ?? "");
  const tierLabel = (id: string) => TIER_NAME[id as keyof typeof TIER_NAME] ?? id;
  const catLabel  = (id: string) => categories.find((c) => c.id === id)?.name_el ?? id;

  function placeOf(g: StaffGroup): string | null {
    const limited = g.grants.some((x) => PERMISSIONS.find((p) => p.id === x.permission)?.scoped);
    if (!limited) return null;
    const d = toDraft(g);
    return d.everywhere ? "Σε όλες τις κατηγορίες" : `Μόνο σε: ${[...d.tiers.map(tierLabel), ...d.categories.map(catLabel)].join(", ")}`;
  }

  function open(next: Draft) {
    setDraft(next); setFind(""); setError(null); setSaved(null);
    requestAnimationFrame(() => {
      form.current?.scrollIntoView({ block: "start", behavior: "smooth" });
      form.current?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
    });
  }
  const edit = (next: Partial<Draft>) => { setDraft((d) => d && { ...d, ...next }); setError(null); };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    if (!draft.name.trim())   { setError("Γράψε όνομα ομάδας."); return; }
    if (!draft.chosen.length) { setError("Διάλεξε τουλάχιστον ένα δικαίωμα."); return; }
    if (hasPlace && !draft.everywhere && !draft.tiers.length && !draft.categories.length) { setError("Διάλεξε σε ποιες κατηγορίες ισχύει."); return; }
    if (!draft.everywhere && !draft.tiers.length && draft.chosen.some((id) => PERMISSIONS.find((p) => p.id === id)?.tierOnly)) {
      setError("Η τιμή είναι ίδια για όλη την ομάδα τιμής. Διάλεξε τουλάχιστον μία ομάδα τιμής ή βγάλε το δικαίωμα για τις τιμές."); return;
    }
    setBusy(true);
    const result = await saveGroup({ id: draft.id, name: draft.name, description: draft.description, grants: toGrants(draft) })
      .catch(() => ({ ok: false as const, message: "Δεν αποθηκεύτηκε. Δοκίμασε ξανά." }));
    setBusy(false);
    if (!result.ok) { setError(result.message); return; }
    setSaved(draft.name.trim());
    setDraft(null);
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setAdded(null); setAddError(null); setCopied(false);
    if (!email.trim()) { setAddError("Γράψε το email."); return; }
    if (!groupId)      { setAddError("Διάλεξε ομάδα."); return; }
    setAdding(true);
    const result = await addMember(email, groupId).catch(() => ({ ok: false as const, message: "Δεν αποθηκεύτηκε. Δοκίμασε ξανά." }));
    setAdding(false);
    if (!result.ok) { setAddError(result.message); return; }
    setAdded({ email: email.trim().toLowerCase(), group: labelOf(groupId), as: result.as });
    setEmail("");
  }

  async function copyMessage(to: string) {
    try {
      await navigator.clipboard.writeText(`Σε πρόσθεσα στο προσωπικό του Trustia. Άνοιξε το ${window.location.origin}/admin και συνδέσου με το ${to}.`);
      setCopied(true);
    } catch { setAddError("Δεν αντιγράφηκε. Στείλε τον σύνδεσμο trustia.gr/admin."); }
  }

  const hasPlace = !!draft && PERMISSIONS.some((p) => p.scoped && (draft.chosen.includes(p.id) || neededBy(draft.chosen, p.id)));
  const wanted   = normalize(find);
  const shown    = categories.filter((c) => !draft?.tiers.includes(c.tier) && (!wanted || normalize(c.name_el).includes(wanted)));

  return (
    <div className="staff">
      <style>{`
        .staff h2 { margin: 0 0 0.25rem; font-size: 1.25rem; font-weight: 800; }
        .staff h3 { margin: 0 0 0.75rem; font-size: 1rem; font-weight: 700; }
        .staff-hint { margin: 0; font-size: 0.875rem; line-height: 1.5; color: var(--color-text-muted); }
        .staff-box { background: var(--color-bg-elevated); border: 1px solid var(--color-border); border-radius: 12px; padding: 1.25rem; margin: 0 0 1.5rem; scroll-margin-top: 80px; }
        .staff-top { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.75rem; margin-bottom: 0.75rem; }
        .staff-top h3 { margin: 0; }
        .staff-add { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) auto; gap: 0.75rem; align-items: end; }
        @media (max-width: 640px) { .staff-add { grid-template-columns: minmax(0, 1fr); } }
        .staff-person { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem 1rem; padding: 0.875rem 0; border-top: 1px solid var(--color-border); }
        .staff-person p { margin: 0; overflow-wrap: anywhere; }
        .staff-chips { display: flex; flex-wrap: wrap; gap: 0.5rem; }
        .staff-groups { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr)); gap: 0.75rem; margin-bottom: 1.5rem; }
        .staff-group { display: flex; flex-direction: column; gap: 0.625rem; background: var(--color-bg-elevated); border: 1px solid var(--color-border); border-radius: 12px; padding: 1rem 1.25rem; }
        .staff-group ul { margin: 0; padding-left: 1.1rem; list-style: disc; font-size: 0.875rem; line-height: 1.6; }
        .staff fieldset { border: 0; margin: 1.25rem 0 0; padding: 0; min-width: 0; }
        .staff legend { padding: 0; margin-bottom: 0.5rem; font-size: 0.875rem; font-weight: 600; }
        .staff-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr)); gap: 0.5rem; }
        .staff-pick { display: flex; align-items: flex-start; gap: 0.625rem; padding: 0.75rem; border: 1.5px solid var(--color-border); border-radius: 10px; cursor: pointer; font-size: 0.875rem; }
        .staff-pick:has(input:checked) { border-color: var(--color-primary); background: var(--color-primary-bg); }
        .staff-pick:has(input:focus-visible) { outline: 3px solid var(--color-accent); outline-offset: 2px; }
        .staff-pick:has(input:disabled) { cursor: default; }
        .staff-pick input { width: 18px; height: 18px; margin: 1px 0 0; flex-shrink: 0; accent-color: var(--color-primary); }
        .staff-pick small { display: block; font-size: 0.75rem; line-height: 1.45; color: var(--color-text-muted); }
        .staff-cats { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(190px, 100%), 1fr)); gap: 0.375rem; max-height: 260px; overflow-y: auto; padding: 4px; margin-top: 0.5rem; }
        .staff-cats .staff-pick { padding: 0.5rem 0.625rem; }
        .staff-error { margin: 1rem 0 0; font-size: 0.875rem; font-weight: 600; color: var(--color-danger-text); }
        .staff-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; }
      `}</style>

      <div style={{ marginBottom: "1.5rem" }}>
        <h2>Προσωπικό</h2>
        <p className="staff-hint">Τα δικαιώματα τα έχει η ομάδα. Βάζεις έναν άνθρωπο στην ομάδα και τα παίρνει, τον βγάζεις και τα χάνει αμέσως.</p>
      </div>

      {/* ── Add a person ── */}
      <section className="staff-box">
        <h3>Πρόσθεσε άνθρωπο</h3>
        <form onSubmit={add} className="staff-add" noValidate>
          <Input id="staff-email" type="email" label="Email" placeholder="onoma@gmail.com" autoComplete="off" maxLength={254} value={email} onChange={(e) => { setEmail(e.target.value); setAddError(null); }} />
          <Select id="staff-group" label="Ομάδα" value={groupId} onChange={(e) => { setGroupId(e.target.value); setAddError(null); }}
            options={[{ value: "", label: "Διάλεξε" }, ...groups.map((g) => ({ value: g.id, label: groupLabel(g.name) }))]} />
          <Button type="submit" icon={UserPlus} loading={adding}>Πρόσθεσε</Button>
        </form>
        {group(groupId)?.isSystem && <p className="staff-hint" style={{ marginTop: "0.75rem" }}>Ο Global admin μπορεί τα πάντα, ακόμα και να βγάλει εσένα.</p>}
        {addError && <p role="alert" className="staff-error">{addError}</p>}
        {added && (
          <div role="status" style={{ marginTop: "1rem", fontSize: "0.9375rem", lineHeight: 1.5, overflowWrap: "anywhere" }}>
            {added.as === "already" && <>Ο λογαριασμός {added.email} είναι ήδη στην ομάδα {added.group}.</>}
            {added.as === "added"   && <>Ο λογαριασμός {added.email} μπήκε στην ομάδα {added.group} και έχει ήδη πρόσβαση.</>}
            {added.as === "invited" && <>
              Η πρόσκληση για το {added.email} ισχύει 7 ημέρες. Δεν στέλνεται email, οπότε στείλε εσύ τον σύνδεσμο.
              <span style={{ display: "block", marginTop: "0.625rem" }}>
                <Button size="sm" variant="outline" icon={Copy} onClick={() => copyMessage(added.email)}>{copied ? "Αντιγράφηκε" : "Αντιγραφή μηνύματος"}</Button>
              </span>
            </>}
          </div>
        )}
      </section>

      {/* ── People ── */}
      <section className="staff-box">
        <h3>Μέλη ({members.length})</h3>
        {members.map((m) => (
          <div key={m.userId} className="staff-person">
            <p>
              <b style={{ fontSize: "0.9375rem" }}>{m.name ?? m.email}</b>{m.userId === me && " (εσύ)"}
              {m.name && <span className="staff-hint" style={{ display: "block" }}>{m.email}</span>}
            </p>
            <span className="staff-chips">
              {m.groupIds.map((id) => (
                <ConfirmButton key={id} label={`Βγάλε το ${m.email} από την ομάδα ${labelOf(id)}`}
                  question={m.userId === me ? `Να βγεις εσύ από την ομάδα ${labelOf(id)};` : `Να βγει από την ομάδα ${labelOf(id)};`}
                  yes="Ναι, βγάλε" action={() => removeMember(m.userId, id)}>
                  {labelOf(id)} <X size={14} aria-hidden="true" />
                </ConfirmButton>
              ))}
            </span>
          </div>
        ))}
        {invitations.length > 0 && <h3 style={{ margin: "1.25rem 0 0.75rem" }}>Δεν έχουν συνδεθεί ακόμα</h3>}
        {invitations.map((i) => {
          const over = new Date(i.expiresAt) < new Date();
          return (
            <div key={i.id} className="staff-person">
              <p>
                <b style={{ fontSize: "0.9375rem" }}>{i.email}</b>
                <span className="staff-hint" style={{ display: "block" }}>
                  {labelOf(i.groupId)}, {over ? "έληξε. Πρόσθεσέ το ξανά για νέα πρόσκληση" : `ισχύει έως ${new Date(i.expiresAt).toLocaleDateString("el-GR", { timeZone: "Europe/Athens" })}`}
                </span>
              </p>
              <ConfirmButton label={`Ακύρωσε την πρόσκληση για το ${i.email}`} action={() => cancelInvitation(i.id)}>Ακύρωση</ConfirmButton>
            </div>
          );
        })}
      </section>

      {/* ── Groups ── */}
      <div className="staff-top">
        <h3>Ομάδες</h3>
        {!draft && <Button icon={Plus} onClick={() => open(EMPTY)}>Νέα ομάδα</Button>}
      </div>
      {saved && <p role="status" className="staff-box" style={{ fontSize: "0.9375rem" }}><b>Η ομάδα «{saved}» αποθηκεύτηκε.</b> Ισχύει από τώρα για όλα τα μέλη της.</p>}

      {draft && (
        <form ref={form} onSubmit={save} className="staff-box" noValidate>
          <h3>{draft.id ? `Αλλαγή: ${group(draft.id)?.name ?? ""}` : "Νέα ομάδα"}</h3>
          <div className="staff-two" style={{ gap: "1rem" }}>
            <Input id="group-name" label="Όνομα" placeholder="π.χ. Ελαφριές υπηρεσίες" maxLength={40} value={draft.name} onChange={(e) => edit({ name: e.target.value })} />
            <Input id="group-about" label="Περιγραφή (προαιρετικά)" maxLength={200} value={draft.description} onChange={(e) => edit({ description: e.target.value })} />
          </div>

          <fieldset>
            <legend>Τι μπορεί</legend>
            <div className="staff-two">
              {PERMISSIONS.map((p) => {
                const by = neededBy(draft.chosen, p.id);
                return (
                  <label key={p.id} className="staff-pick">
                    <input type="checkbox" checked={!!by || draft.chosen.includes(p.id)} disabled={!!by} onChange={() => edit({ chosen: toggle(draft.chosen, p.id) })} />
                    <span><b>{p.label}</b><small>{by ? `Χρειάζεται για το «${by.label}».` : p.hint}</small></span>
                  </label>
                );
              })}
            </div>
            <p className="staff-hint" style={{ marginTop: "0.5rem", fontSize: "0.75rem" }}>Ο έλεγχος κριτικών θα προστεθεί όταν φτιαχτεί η σελίδα του.</p>
          </fieldset>

          {hasPlace && (
            <fieldset>
              <legend>Σε ποιες κατηγορίες</legend>
              <div className="staff-two">
                <label className="staff-pick">
                  <input type="radio" name="place" checked={draft.everywhere} onChange={() => edit({ everywhere: true })} />
                  <span><b>Σε όλες</b><small>Και σε όσες προστεθούν αργότερα.</small></span>
                </label>
                <label className="staff-pick">
                  <input type="radio" name="place" checked={!draft.everywhere} onChange={() => edit({ everywhere: false })} />
                  <span><b>Μόνο σε ορισμένες</b><small>Διάλεξε ομάδες τιμής ή μεμονωμένες κατηγορίες.</small></span>
                </label>
              </div>
              {!draft.everywhere && (
                <div style={{ marginTop: "0.75rem" }}>
                  <div className="staff-two">
                    {TIER_ORDER.map((tier) => (
                      <label key={tier} className="staff-pick">
                        <input type="checkbox" checked={draft.tiers.includes(tier)}
                          onChange={() => edit({ tiers: toggle<string>(draft.tiers, tier), categories: draft.categories.filter((id) => categories.find((c) => c.id === id)?.tier !== tier) })} />
                        <span><b>{TIER_NAME[tier]}</b><small>{categories.filter((c) => c.tier === tier).length} κατηγορίες</small></span>
                      </label>
                    ))}
                  </div>
                  {draft.tiers.length < TIER_ORDER.length && (
                    <div style={{ marginTop: "1rem" }}>
                      <Input id="group-find" type="search" label={`Ή μία προς μία${draft.categories.length ? ` (${draft.categories.length} επιλεγμένες)` : ""}`} placeholder="Ψάξε, π.χ. σιδέρωμα" value={find}
                        onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); /* searching must not save */ }} />
                      <div className="staff-cats">
                        {shown.map((c) => (
                          <label key={c.id} className="staff-pick">
                            <input type="checkbox" checked={draft.categories.includes(c.id)} onChange={() => edit({ categories: toggle(draft.categories, c.id) })} />
                            {c.name_el}
                          </label>
                        ))}
                      </div>
                      {shown.length === 0 && <p className="staff-hint">Δεν βρέθηκε κατηγορία.</p>}
                    </div>
                  )}
                </div>
              )}
            </fieldset>
          )}

          {error && <p role="alert" className="staff-error">{error}</p>}
          <div className="staff-actions" style={{ marginTop: "1.25rem" }}>
            <Button type="submit" loading={busy}>{draft.id ? "Αποθήκευση" : "Δημιουργία ομάδας"}</Button>
            <Button variant="ghost" disabled={busy} onClick={() => setDraft(null)}>Άκυρο</Button>
          </div>
        </form>
      )}

      <div className="staff-groups">
        {groups.map((g) => {
          const count = members.filter((m) => m.groupIds.includes(g.id)).length;
          const place = placeOf(g);
          return (
            <article key={g.id} className="staff-group">
              <div>
                <b>{groupLabel(g.name)}</b>
                <span className="staff-hint" style={{ display: "block", fontSize: "0.8125rem" }}>{count === 1 ? "1 μέλος" : `${count} μέλη`}</span>
              </div>
              {g.description && <p className="staff-hint">{g.description}</p>}
              {!g.isSystem && <>
                <ul>{PERMISSIONS.filter((p) => g.grants.some((x) => x.permission === p.id)).map((p) => <li key={p.id}>{p.label}</li>)}</ul>
                {place && <p style={{ margin: 0, fontSize: "0.8125rem", fontWeight: 600, lineHeight: 1.5 }}>{place}</p>}
                <div className="staff-actions" style={{ marginTop: "auto" }}>
                  <Button size="sm" variant="outline" icon={Pencil} aria-label={`Αλλαγή της ομάδας ${g.name}`} onClick={() => open(toDraft(g))}>Αλλαγή</Button>
                  <ConfirmButton variant="ghost" label={`Διαγραφή της ομάδας ${g.name}`} question={`Να διαγραφεί η ομάδα ${g.name};`} yes="Ναι, διάγραψε"
                    action={() => deleteGroup(g.id)} onDone={() => { if (draft?.id === g.id) setDraft(null); }}>Διαγραφή</ConfirmButton>
                </div>
              </>}
            </article>
          );
        })}
      </div>
    </div>
  );
}
