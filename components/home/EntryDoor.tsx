// =============================================================
// components/home/EntryDoor.tsx
// =============================================================
// The door of the logo opens and the visitor walks into the site.
// Once per visit, on the homepage only, in under a second. The page
// is already there behind it and can be used at once: the drawing
// lets every click through.
//
// Hidden by default. A tiny inline script turns it on before the first
// paint, so it never appears late, never without JavaScript, and never
// for visitors who asked for less motion.
// =============================================================

import { HOUSE_PATH, DOOR_PATH } from "@/lib/brand";

// The wall is far larger than the screen and has the doorway cut out of it
const WALL = "M-4000 -4000H4120V4120H-4000z M43 63V115H77V63z";

const START = `(function(){try{var d=document.getElementById("entry-door");
if(sessionStorage.getItem("trustia_door")||matchMedia("(prefers-reduced-motion: reduce)").matches||document.hidden||location.hash)return;
sessionStorage.setItem("trustia_door","1");d.setAttribute("data-open","")}catch(e){}})()`;

export default function EntryDoor() {
  return (
    <>
      <style>{`
        #entry-door { display: none; }
        #entry-door[data-open] { display: block; position: fixed; inset: 0; width: 100%; height: 100%; z-index: 1000; pointer-events: none; animation: door-done 0s 0.95s forwards; }
        #entry-door .walk { transform-origin: 60px 90px; animation: door-walk 0.5s 0.42s cubic-bezier(0.6, 0, 0.9, 0.5) forwards; }
        #entry-door .leaf { transform-origin: 43px 0; animation: door-leaf 0.4s 0.12s cubic-bezier(0.4, 0, 0.3, 1) both; }
        @keyframes door-leaf { from { transform: scaleX(1.7); } to { transform: scaleX(0.12); } }
        @keyframes door-walk { to { transform: scale(75); } }
        @keyframes door-done { to { visibility: hidden; } }
      `}</style>
      {/* The script below adds data-open before React starts */}
      <svg id="entry-door" viewBox="-240 -240 600 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true" suppressHydrationWarning>
        <g className="walk">
          <path d={WALL} fillRule="evenodd" fill="var(--color-primary)" />
          <path d={`${HOUSE_PATH} M43 63V115H77V63z`} fillRule="evenodd" fill="var(--color-bg-elevated)" />
          <rect x="28" y="50" width="64" height="13" rx="2" fill="var(--color-primary)" />
          <path className="leaf" d={DOOR_PATH} fill="var(--color-accent)" />
        </g>
      </svg>
      <script dangerouslySetInnerHTML={{ __html: START }} />
    </>
  );
}
