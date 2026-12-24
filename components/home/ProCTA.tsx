// =============================================================
// components/home/ProCTA.tsx
// =============================================================
// The invitation to professionals, at the end of the home page: one
// sentence, the toolbox and one button. Prices and the comparison with
// commission are on /professionals.
// =============================================================

import { getTranslations } from "next-intl/server";
import Button from "@/components/ui/Button";
import ObjectPicture from "@/components/three/ObjectPicture";
import Travels from "@/components/ui/Travels";
import { Link } from "@/i18n/navigation";

export default async function ProCTA() {
  const t = await getTranslations("home");
  return (
    <section id="for-professionals" className="wall pro-cta">
      <div className="wall-in">
        <div className="sheet pro-sheet">
          <style>{`
            /* On a wide screen the dark map stands right above; on a phone the light categories do */
            .pro-cta { padding-block: 4.5rem 3rem; }
            @media (max-width: 860px) { .pro-cta { padding-top: 0; } }
            .pro-sheet { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.5rem 1rem; align-items: center; padding: 1.5rem 1.25rem; }
            .pro-sheet > p, .pro-go { grid-column: 1 / -1; }
            .pro-sheet > p { margin: 0 0 0.75rem; max-width: 60ch; font-size: var(--type-2); line-height: 1.55; color: var(--color-text); }
            @media (min-width: 768px) { .pro-sheet { padding: 2.5rem; } }
          `}</style>
          <h2 className="title-section">{t("proCtaTitle")}</h2>
          <Travels name="object-for-professionals"><div><ObjectPicture name="toolbox" size={96} /></div></Travels>
          <p>{t("proSub")}</p>
          <p><b>{t("proNewTitle")}</b> {t("proNewText")}</p>
          <div className="pro-go" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.25rem 1.25rem" }}>
            <Button size="lg" href="/register/professional">{t("proBtn")}</Button>
            <Link href="/professionals" className="quiet-link">{t("proMore")}</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
