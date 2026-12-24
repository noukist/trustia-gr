// =============================================================
// components/dashboard/BeforeAfterForm.tsx
// =============================================================
// Pick two photos of the same job, see them with the dragging line,
// add a caption and save. PortfolioEditor does the uploading.
// =============================================================

"use client";

import { useEffect, useId, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { useSay } from "@/lib/say";
import BeforeAfterSlider from "@/components/ui/BeforeAfterSlider";

interface Pick { file: File; url: string }

export default function BeforeAfterForm({ types, check, save, onClose }: {
  /** Accepted image types, for the file picker */
  types:   string[];
  /** Returns what is wrong with a file, or "" */
  check:   (file: File) => string;
  /** Uploads and stores the pair; returns an error text, or "" */
  save:    (before: File, after: File, caption: string) => Promise<string>;
  onClose: () => void;
}) {
  const say = useSay();
  const id  = useId();
  const [before,  setBefore]  = useState<Pick | null>(null);
  const [after,   setAfter]   = useState<Pick | null>(null);
  const [caption, setCaption] = useState("");
  const [saving,  setSaving]  = useState(false);
  const [error,   setError]   = useState("");

  // Free each preview when it is replaced or the form closes
  useEffect(() => () => { if (before) URL.revokeObjectURL(before.url); }, [before]);
  useEffect(() => () => { if (after) URL.revokeObjectURL(after.url); }, [after]);

  function pick(file: File | undefined, set: (p: Pick) => void) {
    if (!file) return;
    const wrong = check(file);
    setError(wrong);
    if (!wrong) set({ file, url: URL.createObjectURL(file) });
  }

  async function submit() {
    if (!before || !after) return;
    setSaving(true);
    const failed = await save(before.file, after.file, caption.trim());
    setSaving(false);
    if (failed) setError(failed); else onClose();
  }

  const sides = [
    { key: "before", label: say("Πριν", "Before"), picked: before, set: setBefore },
    { key: "after",  label: say("Μετά", "After"),  picked: after,  set: setAfter },
  ];

  return (
    <div className="baf">
      <style>{`
        .baf { display: grid; gap: 1rem; margin-bottom: 1.5rem; padding: 1.25rem; border-radius: 12px; background: var(--color-bg-light); }
        .baf p { margin: 0; line-height: 1.5; font-size: 0.875rem; color: var(--color-text-muted); }
        .baf-sides { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
        .baf-side { position: relative; display: grid; place-items: center; align-content: center; gap: 0.375rem; aspect-ratio: 4 / 3; border-radius: 10px; border: 2px dashed var(--color-border); background: var(--color-bg-elevated) center / cover; overflow: hidden; cursor: pointer; font-size: 0.875rem; font-weight: 700; color: var(--color-primary-text); }
        .baf-side:hover { border-color: var(--color-primary); }
        .baf-side:has(input:focus-visible) { outline: 3px solid var(--color-accent); outline-offset: 2px; }
        .baf-side input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
        .baf-side span { padding: 0.25rem 0.625rem; border-radius: 999px; background: var(--color-bg-elevated); }
        .baf-caption { width: 100%; min-height: 44px; padding: 0.5rem 0.75rem; border: 1.5px solid var(--color-border); border-radius: 8px; font: inherit; font-size: 1rem; color: var(--color-text); background: var(--color-bg-elevated); }
        .baf-row { display: flex; flex-wrap: wrap; gap: 0.625rem; }
        .baf-row button { display: inline-flex; align-items: center; gap: 0.375rem; min-height: 44px; padding: 0 1.125rem; border-radius: 8px; border: 1.5px solid var(--color-primary); background: var(--color-primary-fill); color: #fff; font: inherit; font-size: 0.875rem; font-weight: 700; cursor: pointer; }
        .baf-row button:disabled { opacity: 0.5; cursor: not-allowed; }
        .baf-row button.quiet { background: none; color: var(--color-primary-text); }
        .baf .baf-error { color: var(--color-danger-text); font-weight: 600; }
        .baf label.name { display: grid; gap: 0.375rem; font-size: 0.875rem; font-weight: 600; color: var(--color-text); }
      `}</style>

      <p>
        {say(
          "Διάλεξε δύο φωτογραφίες του ίδιου χώρου, τραβηγμένες από την ίδια γωνία. Ανέβασε μόνο δικές σου δουλειές, με τη σύμφωνη γνώμη του πελάτη.",
          "Choose two photos of the same place, taken from the same angle. Upload only your own work, with the customer's consent.",
        )}
      </p>

      <div className="baf-sides">
        {sides.map(({ key, label, picked, set }) => (
          <label key={key} className="baf-side" style={picked ? { backgroundImage: `url(${picked.url})`, borderStyle: "solid" } : undefined}>
            {!picked && <ImagePlus size={26} aria-hidden="true" />}
            <span>{picked ? say(`${label}: αλλαγή`, `${label}: change`) : label}</span>
            <input type="file" accept={types.join(",")} aria-label={say(`Φωτογραφία: ${label}`, `Photo: ${label}`)} disabled={saving}
              onChange={(e) => { pick(e.target.files?.[0], set); e.target.value = ""; }} />
          </label>
        ))}
      </div>

      {before && after && (
        <>
          <p>{say("Έτσι θα το βλέπουν οι πελάτες:", "This is how customers will see it:")}</p>
          <BeforeAfterSlider before={before.url} after={after.url} beforeAlt={say("Πριν", "Before")} afterAlt={say("Μετά", "After")} ratio="4 / 3" />
        </>
      )}

      <label className="name" htmlFor={id}>
        {say("Λεζάντα (προαιρετικά)", "Caption (optional)")}
        <input id={id} className="baf-caption" value={caption} maxLength={100} disabled={saving} onChange={(e) => setCaption(e.target.value)}
          placeholder={say("π.χ. Ανακαίνιση μπάνιου σε 6 ημέρες", "e.g. Bathroom renovated in 6 days")} />
      </label>

      {error && <p className="baf-error" role="alert">{error}</p>}

      <div className="baf-row">
        <button type="button" onClick={submit} disabled={!before || !after || saving}>
          {saving && <Loader2 size={15} className="animate-spin" />}
          {saving ? say("Ανεβαίνει…", "Uploading…") : say("Αποθήκευση", "Save")}
        </button>
        <button type="button" className="quiet" onClick={onClose} disabled={saving}>{say("Ακύρωση", "Cancel")}</button>
      </div>
    </div>
  );
}
