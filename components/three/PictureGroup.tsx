// =============================================================
// components/three/PictureGroup.tsx
// =============================================================
// Three of our 3D objects standing together on a pale disc: one large
// in the middle and two smaller in front of it. Used at the top of the
// public pages. Decorative, like ObjectPicture.
// =============================================================

import ObjectPicture from "@/components/three/ObjectPicture";

export default function PictureGroup({ main, left, right, size = 340 }: {
  /** Names of pictures in public/img/objects/ */
  main:  string;
  left:  string;
  right: string;
  /** Largest width in px; it shrinks with its column */
  size?: number;
}) {
  // Position and size of each object, in % of the square
  const spots = [
    { name: main,  width: 66, left: 17, top: 8 },
    { name: left,  width: 38, left: 0,  top: 57 },
    { name: right, width: 38, left: 62, top: 57 },
  ];
  return (
    <div aria-hidden="true" style={{ position: "relative", width: "100%", maxWidth: size, aspectRatio: "1 / 1", margin: "0 auto" }}>
      <div style={{ position: "absolute", inset: "6%", borderRadius: "50%", background: "color-mix(in srgb, var(--color-primary) 10%, #fff)" }} />
      {spots.map((spot) => (
        <div key={spot.name} style={{ position: "absolute", width: `${spot.width}%`, left: `${spot.left}%`, top: `${spot.top}%` }}>
          <ObjectPicture name={spot.name} size={Math.round((size * spot.width) / 100)} fluid />
        </div>
      ))}
    </div>
  );
}
