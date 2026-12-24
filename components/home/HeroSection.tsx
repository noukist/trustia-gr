// =============================================================
// components/home/HeroSection.tsx
// =============================================================
// Full-width hero section for the Trustia.gr homepage.
//
// "use client" because:
//   - Controlled form inputs (category, location state)
//   - useRouter for programmatic navigation on search submit
//   - useTranslations (next-intl client hook)
//
// Visual design:
//   - Light background in the palette's tint, text on the left
//   - The 3D lens (HeroLens) on the right; under the text on phones
//   - Search card: category (type or choose) and place
//     → /services?category=X&placeId=Y&location=Z&lat=N&lng=M
// =============================================================

"use client";

import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { useTranslations, useLocale } from "next-intl";
import { Search } from "lucide-react";
import Button from "@/components/ui/Button";
import CategoryCombobox from "@/components/home/CategoryCombobox";
import HeroLens from "@/components/home/HeroLens";
import LocationAutocomplete, {
  type LocationResult,
} from "@/components/ui/LocationAutocomplete";

export default function HeroSection({ ownWords }: {
  /** The visitor may describe the problem in their own words (switch in the admin settings) */
  ownWords: boolean;
}) {
  const t      = useTranslations("home");
  const locale = useLocale();
  const router = useRouter();

  const [category, setCategory]               = useState<string>("");
  const [selectedLocation, setSelectedLocation] = useState<LocationResult | null>(null);
  // What is typed but not picked from the list; without it the place was lost on submit
  const [typedLocation, setTypedLocation]       = useState("");
  // The lens stops turning by itself once someone starts using the form
  const [touched, setTouched]                   = useState(false);

  /**
   * Push to /services with all chosen filters.
   * When a Google Places location is selected we send:
   *   placeId      → for precise DB/radius matching (PRD §74)
   *   location     → human-readable display name for the search bar
   *   lat / lng    → for distance filtering and sorting
   * When a place was only typed we send its text; /services then compares city names.
   */
  function handleSearch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (category) params.set("category", category);
    if (selectedLocation) {
      params.set("placeId",  selectedLocation.placeId);
      params.set("location", selectedLocation.displayName);
      params.set("lat",      String(selectedLocation.lat));
      params.set("lng",      String(selectedLocation.lng));
    } else if (typedLocation.trim()) {
      params.set("location", typedLocation.trim());
    }
    router.push(`/services?${params.toString()}`);
  }

  const en = locale === "en";

  return (
    <section className="hero">
      {/* Layout needs media queries, which inline styles cannot express */}
      <style>{`
        .hero { background: var(--color-primary-bg); padding: 1.5rem 1.5rem 2.5rem; }
        .hero-grid { max-width: 1200px; margin: 0 auto; display: grid; gap: 0 1.5rem; align-items: center;
          grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); grid-template-areas: "text lens" "form lens"; }
        .hero-text { grid-area: text; align-self: end; }
        .hero-form { grid-area: form; align-self: start; max-width: 480px; }
        .hero-lens { grid-area: lens; position: relative; aspect-ratio: 1368 / 1184; }
        .hero-lens > * { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
        .hero-lens canvas { touch-action: pan-y; cursor: grab; }
        .hero h1 { color: var(--color-heading); font-size: clamp(2.125rem, 4.4vw, 3.5rem); font-weight: 800;
          letter-spacing: -0.03em; line-height: 1.08; margin: 0 0 0.75rem; text-wrap: balance; }
        .hero h1 em { font-style: normal; color: var(--color-accent-large); }
        .hero-card { background: var(--color-bg-elevated); border-radius: 14px; padding: 1.125rem; display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.875rem; margin: 1.5rem 0 1rem; }
        .hero-field { width: 100%; height: 50px; padding: 0 1rem; border: 1.5px solid var(--color-border-strong); border-radius: 10px;
          font: inherit; font-size: 1rem; color: var(--color-text); background: var(--color-bg-elevated); }
        .hero-field:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 1px; border-color: var(--color-primary); }
        .hero-field::placeholder { color: var(--color-text); opacity: 1; }
        .hero-options { position: absolute; z-index: 20; left: 0; right: 0; top: calc(100% + 4px); max-height: 300px; overflow-y: auto;
          margin: 0; padding: 0.375rem; list-style: none; background: var(--color-bg-elevated); border: 1px solid var(--color-border); border-radius: 10px; box-shadow: var(--shadow-lg); }
        .hero-options li { padding: 0.625rem 0.75rem; border-radius: 6px; font-size: 0.9375rem; cursor: pointer; }
        .hero-options li[data-active] { background: var(--color-primary-bg); }
        .hero-options li[aria-selected="true"] { font-weight: 700; }
        @media (max-width: 860px) {
          .hero { padding-top: 1.75rem; }
          .hero-grid { grid-template-columns: minmax(0, 1fr); grid-template-areas: "text" "lens" "form"; }
          .hero-form { max-width: none; }
          .hero-lens { margin: 0 -0.75rem; }
          .hero-card { margin-top: 0.5rem; }
        }
      `}</style>

      <div className="hero-grid">
        <div className="hero-text">
          <h1>{t.rich("heroTagline", { you: (word) => <em>{word}</em> })}</h1>
          <p style={{ color: "var(--color-text)", fontSize: "clamp(1rem, 2vw, 1.125rem)", lineHeight: 1.55, margin: 0 }}>
            {t("heroSub")}
          </p>
        </div>

        <HeroLens
          categoryId={category}
          paused={touched}
          onPick={setCategory}
          label={en ? "Magnifying lens with the tools of each trade turning around it" : "Μεγεθυντικός φακός με τα εργαλεία κάθε επαγγέλματος να γυρίζουν γύρω του"}
        />

        <div className="hero-form">
          {/* The address is for a click that comes before React has started */}
          <form action={en ? "/en/services" : "/services"} onSubmit={handleSearch} onFocus={() => setTouched(true)} className="hero-card">
            <div>
              <p aria-hidden="true" style={{ margin: "0 0 0.375rem", fontWeight: 600, fontSize: "0.9375rem" }}>{en ? "What do you need?" : "Τι χρειάζεσαι;"}</p>
              <CategoryCombobox value={category} onChange={setCategory} locale={locale} ownWords={ownWords} />
            </div>
            <div>
              <p aria-hidden="true" style={{ margin: "0 0 0.375rem", fontWeight: 600, fontSize: "0.9375rem" }}>{en ? "Where?" : "Πού;"}</p>
              {/* Location autocomplete — Google Places-powered, Greece-restricted */}
              <LocationAutocomplete
                nearMe
                placeholder={en ? "e.g. Thessaloniki" : "π.χ. Θεσσαλονίκη"}
                onSelect={setSelectedLocation}
                onTextChange={(text) => {
                  setTypedLocation(text);
                  setSelectedLocation(null); // the text no longer matches the earlier pick
                }}
              />
            </div>
            <Button type="submit" variant="primary" size="lg" icon={Search} fullWidth>
              {t("heroSearch")}
            </Button>
          </form>

          {/* Offer for professionals */}
          <p style={{ margin: 0, fontSize: "0.9375rem", color: "var(--color-text)" }}>
            <strong style={{ background: "var(--color-accent)", color: "var(--color-on-accent)", padding: "0.2rem 0.55rem", borderRadius: "4px", marginRight: "0.5rem", whiteSpace: "nowrap" }}>
              {en ? "6 months free" : "6 μήνες δωρεάν"}
            </strong>
            {en ? "for new professionals" : "για νέους επαγγελματίες"}
          </p>
        </div>
      </div>
    </section>
  );
}
