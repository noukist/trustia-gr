// =============================================================
// components/home/CategoryGrid.tsx
// =============================================================
// The trades people look for most, as 3D objects standing on the wall.
// The object that is pressed travels to the results (components/ui/Travels.tsx).
// Three in a row on a phone, six on a computer.
// =============================================================

import { getTranslations, getLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { popularCategories } from "@/lib/categories";
import { getCategories } from "@/lib/categories-server";
import ObjectPicture from "@/components/three/ObjectPicture";
import Travels from "@/components/ui/Travels";

export default async function CategoryGrid() {
  const [t, locale, categories] = await Promise.all([getTranslations("home"), getLocale(), getCategories()]);
  const shown = popularCategories(categories);

  return (
    <section id="categories" className="wall" style={{ paddingBlock: "1.5rem 2.5rem" }}>
      <div className="wall-in">
        <h2 className="title-section">{t("categoriesHeading")}</h2>
        <div className="trades">
          {shown.map((cat, i) => {
            const picture = <span><ObjectPicture name={cat.picture} size={92} /></span>;
            // Two trades may share an object, but a name may travel only once per page
            const first = shown.findIndex((c) => c.picture === cat.picture) === i;
            return (
              <Link key={cat.id} href={`/services?category=${cat.id}`}>
                {first ? <Travels name={`object-${cat.picture}`}>{picture}</Travels> : picture}
                {/* The longest name gets a place where it may break on a narrow phone */}
                {(locale === "en" ? cat.nameEn : cat.nameEl).replace("χρωματιστής", "χρωμα\u00ADτιστής")}
              </Link>
            );
          })}
        </div>
        <Link href="/services" className="quiet-link">{t("categoriesViewAll")}</Link>
      </div>
    </section>
  );
}
