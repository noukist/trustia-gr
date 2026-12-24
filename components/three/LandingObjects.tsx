// =============================================================
// components/three/LandingObjects.tsx
// =============================================================
// Small celebration after something the visitor did: the calendar
// lands after a booking, and one star per point lands after a review.
// Plays once, takes under a second, and stands still for visitors who
// asked for less motion. Decorative: the message next to it says it.
// =============================================================

import ObjectPicture from "./ObjectPicture";

export default function LandingObjects({ name, count = 1, size }: {
  name:   string;
  count?: number;
  /** Width and height of each picture in px */
  size:   number;
}) {
  return (
    <span className="landing" aria-hidden="true">
      <style>{`
        .landing { display: inline-flex; justify-content: center; }
        .landing > span { animation: landing 0.6s cubic-bezier(0.3, 1.5, 0.5, 1) both; }
        @keyframes landing { from { opacity: 0; transform: translateY(-60px) rotate(-18deg) scale(0.7); } 40% { opacity: 1; } }
        @media (prefers-reduced-motion: reduce) { .landing > span { animation: none; } }
      `}</style>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} style={{ animationDelay: `${i * 0.09}s` }}>
          <ObjectPicture name={name} size={size} />
        </span>
      ))}
    </span>
  );
}
