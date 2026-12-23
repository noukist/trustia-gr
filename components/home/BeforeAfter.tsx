// =============================================================
// components/home/BeforeAfter.tsx
// =============================================================
// One room in six stages, from ruin to home (components/home/RoomStory.tsx).
// The pictures are computer renders of an invented room, and the text
// says so. They are not photos of a professional's work.
// =============================================================

import { useTranslations } from "next-intl";
import RoomStory from "@/components/home/RoomStory";

export default function BeforeAfter() {
  const t = useTranslations("home");

  return (
    <section className="room-section">
      <div className="room-head">
        <h2>{t("baTitle")}</h2>
        <p>{t("baText")}</p>
      </div>
      <RoomStory />
      <p className="room-note">{t("roomNote")}</p>
    </section>
  );
}
