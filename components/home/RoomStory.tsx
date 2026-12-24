// =============================================================
// components/home/RoomStory.tsx
// =============================================================
// One room, from ruin to home, in the order the work is really done.
// Dragging over the picture moves the work forward or back; every
// stage names the professional who did it and leads to them.
//
// It plays through once when it is first seen, then waits for the
// visitor. With reduced motion it does not play by itself, and with
// data saver or without WebGL the pictures simply change.
//
// The ruin is a charcoal drawing; what nobody has worked on yet stays
// a drawing, and every trade brings its own colour.
// Pictures: public/img/room/ (painted by a program; the text says so).
// =============================================================

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Pause, Play } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useCategories } from "@/components/CategoriesProvider";
import type { createRoom } from "@/lib/room-stages";

/** The category behind each stage; the first one is the room as it was found */
const STAGES = [null, "architect", "plastering", "painter", "flooring", "interior-designer", "electrician"] as const;
const LAST = STAGES.length - 1;
/** How long each stage takes to paint, in seconds. The colour going up on the wall is the best part, so it gets the most */
const SECONDS = [4, 2.8, 4.6, 2.8, 3.6, 2.4];
const LENGTH  = SECONDS.reduce((a, b) => a + b, 0);

const picture = (i: number, small: boolean) => `/img/room/stage-${i}${small ? "-small" : ""}.webp`;
/** Progress (0…6) after so many seconds of the story; it rests a moment on every finished stage */
const pace = (seconds: number) => {
  let k = 0;
  while (k < LAST - 1 && seconds >= SECONDS[k]) seconds -= SECONDS[k++];
  return k + Math.min(1, seconds / (SECONDS[k] * 0.85));
};
/** The other way round: the second of the story where this progress is reached */
const secondOf = (p: number) => SECONDS.reduce((sum, s, k) => sum + s * Math.max(0, Math.min(1, p - k)) * (p - k < 1 ? 0.85 : 1), 0);

export default function RoomStory() {
  const t = useTranslations("home");
  const categories = useCategories();
  const frame  = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const room   = useRef<ReturnType<typeof createRoom>>(null);
  const ready  = useRef(0);      // how far the pictures have loaded
  const at     = useRef(0);      // the exact progress, 0…6
  const raf    = useRef(0);
  const [progress, setProgress] = useState(0);
  const [drawn, setDrawn]       = useState(false); // the canvas has taken over from the pictures
  const [playing, setPlaying]   = useState(false);

  const show = useCallback((p: number) => {
    at.current = p;
    setProgress(p);
    room.current?.draw(Math.min(p, ready.current), 0.3 + 0.32 * Math.min(1, p / 5));
  }, []);

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    setPlaying(false);
  }, []);

  /** Moves to a stage; without an end it plays the whole story */
  const play = useCallback((to = LAST, seconds = LENGTH) => {
    cancelAnimationFrame(raf.current);
    const from = to === LAST && at.current >= LAST ? 0 : at.current;
    const whole = seconds === LENGTH;
    const begin = secondOf(from);
    const time = whole ? LENGTH - begin : seconds;
    let start = 0;
    setPlaying(whole);
    const step = (now: number) => {
      start ||= now;
      const f = Math.min(1, (now - start) / 1000 / time);
      show(whole ? pace(begin + f * time) : from + (to - from) * f * f * (3 - 2 * f));
      if (f < 1) raf.current = requestAnimationFrame(step);
      else setPlaying(false);
    };
    raf.current = requestAnimationFrame(step);
  }, [show]);

  // Nothing is downloaded until the visitor comes near
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const calm  = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saver = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    let gone = false;
    let seen = false;
    let begun = false;

    const get = async (src: string) => {
      // Unpacked away from the main thread, so the page stays free while it loads
      const answer = await fetch(src);
      if (!answer.ok) throw new Error(`${src}: ${answer.status}`);
      return createImageBitmap(await answer.blob());
    };

    const begin = () => {
      if (begun || calm || gone || !seen || ready.current < 2) return;
      begun = true;
      if (at.current === 0) play();
    };

    async function load() {
      const small = el!.clientWidth * Math.min(2, devicePixelRatio) < 1000;
      try {
        const { createRoom: create } = await import("@/lib/room-stages");
        if (gone || !canvas.current) return;
        const r = create(canvas.current);
        if (!r) return;
        room.current = r;
        r.setPicture(0, await get(picture(0, small)));
        for (let i = 1; i <= LAST; i++) {
          const [img, map] = await Promise.all([get(picture(i, small)), get(`/img/room/map-${i - 1}.webp`)]);
          if (gone) return;
          r.setPicture(i, img);
          r.setMap(i - 1, map);
          ready.current = i;
          if (i === 1) setDrawn(true);
          show(at.current);
          begin();
        }
      } catch (err) {
        console.warn("[RoomStory] keeping the pictures:", err);
        setDrawn(false);
      }
    }

    const near = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      near.disconnect();
      if (!saver) load();
    }, { rootMargin: "500px" });
    const inView = new IntersectionObserver(([e]) => {
      seen = e.intersectionRatio >= 0.55;
      if (seen) begin();
      else if (e.intersectionRatio === 0) stop();
    }, { threshold: [0, 0.55] });
    const resized = new ResizeObserver(() => show(at.current));
    near.observe(el);
    inView.observe(el);
    resized.observe(el);

    return () => {
      gone = true;
      near.disconnect();
      inView.disconnect();
      resized.disconnect();
      cancelAnimationFrame(raf.current);
      room.current?.dispose();
      room.current = null;
      ready.current = 0;
    };
  }, [play, show, stop]);

  const go = (i: number) => {
    stop();
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (calm || !drawn) show(i);
    else play(i, 0.5 + 0.9 * Math.abs(i - at.current) ** 0.6);
  };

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
            <source media="(max-width: 640px)" srcSet={picture(still, true)} />
            <img src={picture(still, false)} alt={t("roomAlt")} loading="lazy" decoding="async" width={1440} height={900} />
          </picture>
        )}
        <canvas ref={canvas} role="img" aria-label={t("roomAlt")} hidden={!drawn} />
        <input
          type="range" min={0} max={LAST} step={0.01} value={progress}
          aria-label={t("roomSlider")} aria-valuetext={now ? `${t(`roomStage${now}`)}, ${t(`roomWho${now}`)}` : t("roomStage0")}
          onPointerDown={stop}
          onKeyDown={(e) => {
            // One key press, one stage
            const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
            if (!step) return;
            e.preventDefault();
            go(Math.max(0, Math.min(LAST, Math.round(at.current) + step)));
          }}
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
