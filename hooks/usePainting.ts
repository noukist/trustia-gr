// =============================================================
// hooks/usePainting.ts
// =============================================================
// A picture that is painted stroke by stroke: several pictures of one
// scene, and between each two a "time map" that says when every stroke
// lands (lib/room-stages.js). Used by the renovation on the home page
// and the workbench on the page for professionals.
//
// It plays through once when it is first seen, then waits for the
// visitor. With reduced motion it does not play by itself, and with
// data saver or without WebGL the plain pictures simply change.
// =============================================================

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { createRoom } from "@/lib/room-stages";

/** One painting. Keep it outside the component, so it stays the same object */
export interface Painting {
  /** Folder under public/img with stage-N.webp, map-N.webp, each also as -small */
  folder: string;
  /** Seconds each change takes; there is one picture more than there are changes */
  seconds: readonly number[];
  /** How soft the edge of a stroke is, per change */
  soft: readonly number[];
  /** Where a narrow frame looks (0 left, 1 right) at this progress */
  focus: (progress: number) => number;
}

export const pictureOf = (painting: Painting, i: number, small: boolean) =>
  `/img/${painting.folder}/stage-${i}${small ? "-small" : ""}.webp`;

/** Part of a change's time spent painting; the rest is a pause on the finished stage */
const BUSY = 0.85;

/** Progress after so many seconds of the story */
function progressAt(seconds: number, steps: readonly number[]) {
  let k = 0;
  while (k < steps.length - 1 && seconds >= steps[k]) seconds -= steps[k++];
  return k + Math.min(1, seconds / (steps[k] * BUSY));
}
/** The other way round: the second of the story where this progress is reached */
const secondOf = (p: number, steps: readonly number[]) =>
  steps.reduce((sum, s, k) => sum + s * Math.max(0, Math.min(1, p - k)) * (p - k < 1 ? BUSY : 1), 0);

export function usePainting(painting: Painting) {
  const { folder, seconds: steps, soft, focus } = painting;
  const last   = steps.length;
  const length = steps.reduce((a, b) => a + b, 0);

  const frame  = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const room   = useRef<ReturnType<typeof createRoom>>(null);
  const ready  = useRef(0);      // how far the pictures have loaded
  const at     = useRef(0);      // the exact progress, 0…last
  const raf    = useRef(0);
  const [progress, setProgress] = useState(0);
  const [drawn, setDrawn]       = useState(false); // the canvas has taken over from the pictures
  const [playing, setPlaying]   = useState(false);

  const show = useCallback((p: number) => {
    at.current = p;
    setProgress(p);
    room.current?.draw(Math.min(p, ready.current), focus(p));
  }, [focus]);

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    setPlaying(false);
  }, []);

  /** Moves to a stage; without an end it plays the whole story */
  const play = useCallback((to = last, seconds = length) => {
    cancelAnimationFrame(raf.current);
    const from = to === last && at.current >= last ? 0 : at.current;
    const whole = seconds === length;
    const begin = secondOf(from, steps);
    const time = whole ? length - begin : seconds;
    let start = 0;
    setPlaying(whole);
    const step = (now: number) => {
      start ||= now;
      const f = Math.min(1, (now - start) / 1000 / time);
      show(whole ? progressAt(begin + f * time, steps) : from + (to - from) * f * f * (3 - 2 * f));
      if (f < 1) raf.current = requestAnimationFrame(step);
      else setPlaying(false);
    };
    raf.current = requestAnimationFrame(step);
  }, [show, steps, last, length]);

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
        const r = create(canvas.current, soft);
        if (!r) return;
        room.current = r;
        r.setPicture(0, await get(pictureOf(painting, 0, small)));
        for (let i = 1; i <= last; i++) {
          const [img, map] = await Promise.all([get(pictureOf(painting, i, small)), get(`/img/${folder}/map-${i - 1}${small ? "-small" : ""}.webp`)]);
          if (gone) return;
          r.setPicture(i, img);
          r.setMap(i - 1, map);
          ready.current = i;
          if (i === 1) setDrawn(true);
          show(at.current);
          begin();
        }
      } catch (err) {
        console.warn("[usePainting] keeping the pictures:", err);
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
  }, [painting, folder, soft, last, play, show, stop]);

  const go = (i: number) => {
    stop();
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (calm || !drawn) show(i);
    else play(i, 0.5 + 0.9 * Math.abs(i - at.current) ** 0.6);
  };

  /** For the range input: one arrow key, one stage */
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    go(Math.max(0, Math.min(last, Math.round(at.current) + step)));
  };

  return { frame, canvas, progress, drawn, playing, play, stop, go, show, onKeyDown };
}
