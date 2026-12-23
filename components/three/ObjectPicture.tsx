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
import { readObjectPalette } from "@/lib/three/palette";

// One drawing at a time, and each object only once per visit
const drawn = new Map<string, Promise<string>>();
let queue: Promise<unknown> = Promise.resolve();

function draw(name: string): Promise<string> {
  let url = drawn.get(name);
  if (!url) {
    url = queue.then(async () => {
      const { applyPalette, picture } = await import("@/lib/three/objects");
      applyPalette(readObjectPalette());
      return picture(name) as Promise<string>;
    });
    queue = url.catch(() => {}); // one failure must not stop the rest
    drawn.set(name, url);
  }
  return url;
}

export default function ObjectPicture({ name, size, className }: {
  name:       string;
  /** Shown width and height in px */
  size:       number;
  className?: string;
}) {
  const ready = `/img/objects/${name}.webp`;
  const [src, setSrc] = useState(ready);

  useEffect(() => {
    if (!readObjectPalette()) return;
    let gone = false;
    draw(name).then((url) => { if (!gone) setSrc(url); }).catch(() => {}); // the ready picture stays
    return () => { gone = true; };
  }, [name]);

  return (
    // eslint-disable-next-line @next/next/no-img-element -- small, pre-sized, and swapped for a blob: URL
    <img src={src} alt="" width={size} height={size} loading="lazy" decoding="async" className={className}
      style={{ width: size, height: size, maxWidth: "100%", objectFit: "contain", display: "block" }} />
  );
}
