// =============================================================
// components/home/HowItWorks.tsx
// =============================================================
// The three things a visitor does here, in this order: find, agree,
// judge. Same objects and same words as the rest of the site.
// Server Component; looks: "HOW IT WORKS" in app/globals.css.
// =============================================================

import { getTranslations } from "next-intl/server";
import ObjectPicture from "@/components/three/ObjectPicture";
import { Link } from "@/i18n/navigation";
import { getCategories } from "@/lib/categories-server";

export default async function HowItWorks() {
  const t = await getTranslations("home");
  const count = (await getCategories()).length;

  const steps = [
    { picture: "search",   title: t("howHomeStep1Title"), text: t("howHomeStep1Desc", { count }) },
    { picture: "calendar", title: t("howHomeStep2Title"), text: t("howHomeStep2Desc") },
    { picture: "star",     title: t("howHomeStep3Title"), text: t("howHomeStep3Desc") },
  ];

  return (
    <section id="how-it-works" className="how">
      <h2>{t("howSectionHeading")}</h2>
      <ol>
        {steps.map((step) => (
          <li key={step.picture}>
            <ObjectPicture name={step.picture} size={132} />
            <h3>{step.title}</h3>
            <p>{step.text}</p>
          </li>
        ))}
      </ol>
      <Link href="/reviews-policy">{t("howReviewsLink")}</Link>
    </section>
  );
}
