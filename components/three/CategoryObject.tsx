// =============================================================
// components/three/CategoryObject.tsx
// =============================================================
// The large 3D object on top of a category page. A ready picture is
// shown first and stays when 3D is not possible or not wanted (no
// graphics card, data saver, reduced motion). Decorative: the title
// next to it names the category. Admins switch it off in "Εμφάνιση".
// =============================================================

"use client";

import { useEffect, useRef, useState } from "react";
import { onPaletteChange, readObjectPalette, type ObjectPalette } from "@/lib/three/palette";

interface Single {
  setPalette(palette?: ObjectPalette): void;
  dispose(): void;
}

export default function CategoryObject({ name }: {
  /** Key of the object, see lib/categoryPictures.ts */
  name: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const saver = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saver || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let gone = false;
    let view: Single | null = null;

    async function start() {
      try {
        const { createSingle } = await import("@/lib/three/single");
        if (gone || !canvas.current) return;
        view = createSingle(canvas.current, { id: name, palette: readObjectPalette() });
        setReady(true);
      } catch (err) {
        console.warn("[CategoryObject] 3D not available, keeping the picture:", err);
      }
    }
    // After the page is interactive; Safari has no requestIdleCallback
    const idle = window.requestIdleCallback
      ? window.requestIdleCallback(start, { timeout: 1500 })
      : window.setTimeout(start, 300);
    const offPalette = onPaletteChange((p) => view?.setPalette(p));

    return () => {
      gone = true;
      offPalette();
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      else clearTimeout(idle);
      view?.dispose();
    };
  }, [name]);

  return (
    <div className="category-object" aria-hidden="true">
      <style>{`
        .category-object { position: relative; flex-shrink: 0; width: clamp(112px, 24vw, 240px); aspect-ratio: 1; }
        .category-object > img, .category-object > canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
      `}</style>
      {/* eslint-disable-next-line @next/next/no-img-element -- replaced by the canvas a moment later */}
      {!ready && <img src={`/img/objects/large/${name}.webp`} alt="" width={800} height={800} fetchPriority="high" />}
      <canvas ref={canvas} style={{ visibility: ready ? "visible" : "hidden" }} />
    </div>
  );
}
