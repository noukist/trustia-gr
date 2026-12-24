// =============================================================
// components/services/NamePlate.tsx
// =============================================================
// One person in the results, like a name next to a doorbell: who they are,
// what the last customer wrote, and the gold button that calls. The rest
// (hours, prices, way of booking) is on the profile, one press away.
// =============================================================

import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { isSamePlace, placeName } from "@/lib/places";
import type { Fact } from "@/lib/review-facts";
import { isDemoProfessional } from "@/lib/demo";
import DemoLabel from "@/components/ui/DemoLabel";
import CallBell from "@/components/professional/CallBell";

export interface Plate {
  id:           string;
  slug:         string | null;
  first_name:   string;
  last_name:    string;
  avatar_url:   string | null;
  city:         string | null;
  rating:       number;
  review_count: number;
  price_text:   string | null;
  distanceKm:   number | null;
  comesHere?:   boolean;
  openToday:    boolean;
}

/** What people typed themselves stays Greek on the English pages: screen readers and the browser's translation need to know */
const languageOf = (text: string) => /[\u0370-\u03ff]/.test(text) ? "el" : undefined;

export default function NamePlate({ pro, trade, here, said, fact, foot }: {
  pro:    Plate;
  /** Only when the list mixes trades; otherwise the title says it */
  trade?: string;
  /** The searched place: not repeated next to everybody who is there */
  here?:  string;
  /** The newest written review, good or bad */
  said?:  string;
  /** What most customers confirmed, such as "kept the price: 3 of 3" */
  fact?:  Fact | null;
  /** One more button under the row, such as "remove" in the saved list */
  foot?:  ReactNode;
}) {
  const t      = useTranslations("services");
  const locale = useLocale();
  const name   = `${pro.first_name} ${pro.last_name}`;
  const far    = pro.distanceKm === null ? "" : pro.comesHere ? t("comesHere") : pro.distanceKm < 1 ? "<1 km" : `${Math.round(pro.distanceKm)} km`;

  return (
    // Search engines may not quote made-up people
    <article className="plate" data-nosnippet={isDemoProfessional(pro.id) || undefined}>
      {pro.avatar_url
        // eslint-disable-next-line @next/next/no-img-element -- uploaded by the professional, already small
        ? <img src={pro.avatar_url} alt="" className="plate-face" />
        : <span aria-hidden="true" lang={languageOf(name)} className="plate-face">{pro.first_name.charAt(0)}{pro.last_name.charAt(0)}</span>}

      <div style={{ minWidth: 0 }}>
        <h2 className="plate-name">
          <Link href={pro.slug ? `/professional/${pro.slug}` : "#"}>{name} <DemoLabel id={pro.id} /></Link>
        </h2>
        <p className="plate-facts">
          {pro.review_count > 0
            ? <span><b><span aria-hidden="true">★</span> {pro.rating.toFixed(1)}</b> ({pro.review_count} {t("reviews")})</span>
            : <span>{t("newHere")}</span>}
          {pro.price_text && <span lang={languageOf(pro.price_text)}>{pro.price_text}</span>}
          {trade && <span>{trade}</span>}
          {pro.city && (!here || !isSamePlace(pro.city, here)) ? <span>{placeName(pro.city, locale)}{far && `, ${far}`}</span> : far && <span>{far}</span>}
          {fact && <span>{fact.label}: {fact.yes} {locale === "en" ? "of" : "από"} {fact.all}</span>}
          {pro.openToday && <b>{t("worksToday")}</b>}
        </p>
      </div>

      <CallBell professionalId={pro.id} name={name} />
      {said && <p lang={languageOf(said)} className="plate-said">«{said}»</p>}
      {foot && <div className="plate-foot">{foot}</div>}
    </article>
  );
}
