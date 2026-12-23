// =============================================================
// components/home/HeroLens.tsx
// =============================================================
// The 3D magnifying lens of the homepage hero.
//
// A ready picture is shown first and stays whenever 3D is not
// possible (old device, data saver). three.js loads only after the
// page is interactive, so it never delays the search form.
//
// The lens and the search form follow each other: choosing a category
// brings its object to the lens, and picking an object fills the field.
// =============================================================

"use client";

import { useEffect, useRef, useState } from "react";
import { useCategories } from "@/components/CategoriesProvider";
import { lensRing } from "@/lib/categories";
import { onPaletteChange, readObjectPalette, type ObjectPalette } from "@/lib/three/palette";

interface Lens {
  go(index: number): void;
  setPlaying(on: boolean): void;
  setPalette(palette?: ObjectPalette): void;
  dispose(): void;
}

export default function HeroLens({ categoryId, paused, onPick, label }: {
  /** Chosen category; "" means all services (the house) */
  categoryId: string;
  /** Stops the automatic turning, e.g. while the form is being filled */
  paused:     boolean;
  onPick:     (categoryId: string) => void;
  label:      string;
}) {
  const ring   = lensRing(useCategories());
  const rings  = useRef(ring); // the lens is built once, with the categories of that moment
  const canvas = useRef<HTMLCanvasElement>(null);
  const lens   = useRef<Lens | null>(null);
  const pick   = useRef(onPick);
  const [ready, setReady] = useState(false);

  useEffect(() => { pick.current = onPick; }, [onPick]);

  useEffect(() => {
    const saver = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saver) return;
    let gone = false;

    async function start() {
      try {
        const { createLens } = await import("@/lib/three/lens");
        if (gone || !canvas.current) return;
        lens.current = createLens(canvas.current, {
          services: rings.current.map((r) => ({ id: r.object })),
          palette:  readObjectPalette(),
          still:    matchMedia("(prefers-reduced-motion: reduce)").matches,
          onPick:   (i: number) => pick.current(rings.current[i].categoryId),
        }) as Lens;
        setReady(true);
      } catch (err) {
        console.warn("[HeroLens] 3D not available, keeping the picture:", err);
      }
    }

    // Safari has no requestIdleCallback
    const idle = window.requestIdleCallback
      ? window.requestIdleCallback(start, { timeout: 1500 })
      : window.setTimeout(start, 300);

    const offPalette = onPaletteChange((p) => lens.current?.setPalette(p));

    return () => {
      gone = true;
      offPalette();
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      else clearTimeout(idle);
      lens.current?.dispose();
      lens.current = null;
    };
  }, []);

  useEffect(() => { if (paused) lens.current?.setPlaying(false); }, [paused, ready]);

  // Categories without an object of their own are shown by the house.
  // Skipped until someone chooses, so the opening animation is not disturbed.
  const chosen = useRef(categoryId);
  useEffect(() => {
    if (chosen.current === categoryId) return;
    chosen.current = categoryId;
    lens.current?.setPlaying(false);
    lens.current?.go(Math.max(0, rings.current.findIndex((r) => r.categoryId === categoryId)));
  }, [categoryId]);

  return (
    <div className="hero-lens">
      {!ready && (
        // eslint-disable-next-line @next/next/no-img-element -- replaced by the canvas a moment later
        <img src="/img/lens.webp" srcSet="/img/lens-small.webp 640w, /img/lens.webp 1000w" sizes="(max-width: 900px) 100vw, 560px" alt="" fetchPriority="high" />
      )}
      <canvas ref={canvas} role="img" aria-label={label} style={{ visibility: ready ? "visible" : "hidden" }} />
    </div>
  );
}
