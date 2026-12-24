// =============================================================
// components/three/ObjectPicture.tsx
// =============================================================
// A still picture of one 3D object (category cards, bookings,
// empty states). Decorative: the text next to it carries the meaning.
//
// The ready pictures in public/img/objects/ are teal and gold. When
// the admin has chosen other colours, the object is drawn again in
// the browser in those colours and replaces the ready picture.
// =============================================================

"use client";

import { useEffect, useState } from "react";
import { onPaletteChange, readObjectPalette, type ObjectPalette } from "@/lib/three/palette";

// One drawing at a time, and each object only once per visit
const drawn = new Map<string, Promise<string>>();
let queue: Promise<unknown> = Promise.resolve();

function draw(name: string, palette: ObjectPalette): Promise<string> {
  const key = `${name} ${Object.values(palette).join()}`;
  let url = drawn.get(key);
  if (!url) {
    url = queue.then(async () => {
      const [{ applyPalette, picture }] = await Promise.all([
        import("@/lib/three/objects"),
        import("@/lib/three/objects-more"), // adds the less common trades to `picture`
      ]);
      applyPalette(palette);
      return picture(name) as Promise<string>;
    });
    queue = url.catch(() => { drawn.delete(key); }); // one failure must not stop the rest, and may be tried again
    drawn.set(key, url);
  }
  return url;
}

export default function ObjectPicture({ name, size, className, fluid }: {
  name:       string;
  /** Shown width and height in px */
  size:       number;
  className?: string;
  /** Fill the column instead of keeping a fixed size; `size` is then the largest it gets, and picks the file */
  fluid?:     boolean;
}) {
  const ready = `/img/objects/${name}.webp`;
  const [src, setSrc] = useState(ready);

  useEffect(() => {
    let turn = 0; // a newer choice of colours wins over a drawing still under way
    function show(palette: ObjectPalette | undefined) {
      const mine = ++turn;
      if (!palette) { setSrc(ready); return; }
      draw(name, palette).then((url) => { if (mine === turn) setSrc(url); }).catch(() => {}); // the picture shown stays
    }
    if (readObjectPalette()) show(readObjectPalette());
    const off = onPaletteChange(show);
    return () => { turn = -1; off(); };
  }, [name, ready]);

  return (
    // A phone needs a quarter of the pixels: small/ is made by tools/small-pictures.mjs
    // eslint-disable-next-line @next/next/no-img-element -- small, pre-sized, and swapped for a blob: URL
    <img src={src} srcSet={src === ready ? `/img/objects/small/${name}.webp 240w, ${ready} 480w` : undefined} sizes={`${size}px`}
      alt="" width={size} height={size} loading="lazy" decoding="async" className={className}
      style={{ width: fluid ? "100%" : size, height: fluid ? "auto" : size, maxWidth: "100%", objectFit: "contain", display: "block" }} />
  );
}
