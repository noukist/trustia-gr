// =============================================================
// components/home/RoomStory.tsx
// =============================================================
// One room, from ruin to home, in the order the work is really done.
// Dragging over the picture moves the work forward or back; every
// stage names the professional who did it and leads to them.
// The ruin is a charcoal drawing; what nobody has worked on yet stays
// a drawing, and every trade brings its own colour.
//
// How it is drawn and when it plays: hooks/usePainting.ts.
// Pictures: public/img/room/ (painted by a program; the text says so).
// =============================================================

"use client";

import { useTranslations } from "next-intl";
import { Pause, Play } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useCategories } from "@/components/CategoriesProvider";
import { pictureOf, usePainting, type Painting } from "@/hooks/usePainting";

/** The category behind each stage; the first one is the room as it was found */
const STAGES = [null, "architect", "plastering", "painter", "flooring", "interior-designer", "electrician"] as const;
const LAST = STAGES.length - 1;

const ROOM: Painting = {
  folder: "room",
  // The colour going up on the wall is the best part, so it gets the most time
  seconds: [4, 2.8, 4.6, 2.8, 3.6, 2.4],
  // Paint is crisp; the evening light comes slowly
  soft: [0.03, 0.02, 0.014, 0.02, 0.02, 0.12],
  focus: (p) => 0.3 + 0.32 * Math.min(1, p / 5),
};

export default function RoomStory() {
  const t = useTranslations("home");
  const categories = useCategories();
  const { frame, canvas, progress, drawn, playing, play, stop, go, show, onKeyDown } = usePainting(ROOM);

  // The stage being worked on: from the first stroke until the next one starts
  const now    = Math.min(LAST, Math.ceil(progress - 0.04));
  const still  = Math.round(progress);
  const id     = STAGES[now];
  const exists = id && categories.some((c) => c.id === id);

  return (
    <div className="room">
      <div className="room-frame" ref={frame}>
        {/* The plain pictures: first paint, data saver, no WebGL */}
        {!drawn && (
          <picture>
            <source media="(max-width: 640px)" srcSet={pictureOf(ROOM, still, true)} />
            <img src={pictureOf(ROOM, still, false)} alt={t("roomAlt")} loading="lazy" decoding="async" width={1440} height={900} />
          </picture>
        )}
        <canvas ref={canvas} role="img" aria-label={t("roomAlt")} hidden={!drawn} />
        <input
          type="range" min={0} max={LAST} step={0.01} value={progress}
          aria-label={t("roomSlider")} aria-valuetext={now ? `${t(`roomStage${now}`)}, ${t(`roomWho${now}`)}` : t("roomStage0")}
          onPointerDown={stop}
          onKeyDown={onKeyDown}
          onChange={(e) => { stop(); show(Number(e.target.value)); }}
        />
        {/* Who is at work: a label like the ones beside a painting. The text under the picture says the same to a screen reader */}
        {now > 0 && <p key={now} className="room-who" aria-hidden="true">{t(`roomWho${now}`)}</p>}
        {drawn && (
          <button type="button" className="room-play" onClick={() => (playing ? stop() : play())} aria-label={t(playing ? "roomPause" : "roomPlay")}>
            {playing ? <Pause size={20} aria-hidden /> : <Play size={20} aria-hidden />}
          </button>
        )}
      </div>

      <ol className="room-stages" style={{ "--at": progress / LAST } as React.CSSProperties}>
        {STAGES.map((stage, i) => (
          <li key={i}>
            <button type="button" aria-current={i === now ? "step" : undefined} data-done={progress >= i - 0.02} onClick={() => go(i)}>
              {t(`roomStage${i}`)}
            </button>
          </li>
        ))}
      </ol>

      <div className="room-said">
        <p>{t(`roomText${now}`)}</p>
        {exists && <Link href={`/services?category=${id}`}>{t(`roomLink${now}`)}</Link>}
      </div>
    </div>
  );
}
