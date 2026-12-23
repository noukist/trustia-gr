// =============================================================
// components/professional/ToolboxProgress.tsx
// =============================================================
// A toolbox that fills while a professional registers: every finished
// step drops one tool in. Going back takes the tool out again.
// Decorative: the step dots under it carry the progress.
// =============================================================

import ObjectPicture from "@/components/three/ObjectPicture";

/** One tool per step, in the order they land; left is the place over the box in % */
const TOOLS = [
  { name: "painter",     left: 13, tilt: -12 },
  { name: "hairdresser", left: 68, tilt: 172 },
  { name: "electrician", left: 41, tilt: 180 },
  { name: "makeup",      left: 27, tilt: 0 },
  { name: "gardener",    left: 55, tilt: 6 },
];

export default function ToolboxProgress({ done }: {
  /** How many steps are finished */
  done: number;
}) {
  return (
    <div className="toolbox" aria-hidden="true">
      <style>{`
        .toolbox { position: relative; width: 230px; height: 184px; margin: 0 auto 1.25rem; }
        .toolbox-box { position: absolute; left: 15px; bottom: -36px; }
        .toolbox-tool { position: absolute; top: 14px; margin-left: -10px; opacity: 0; transform: translateY(-70px); transition: transform 0.45s cubic-bezier(0.5, 0, 0.9, 0.6), opacity 0.2s; }
        .toolbox-tool[data-in] { opacity: 1; transform: none; }
        @media (prefers-reduced-motion: reduce) { .toolbox-tool { transition: none; } }
      `}</style>
      {TOOLS.map((tool, i) => (
        <div key={tool.name} className="toolbox-tool" data-in={i < done || undefined} style={{ left: `${tool.left}%` }}>
          <div style={{ transform: `rotate(${tool.tilt}deg)` }}><ObjectPicture name={tool.name} size={64} /></div>
        </div>
      ))}
      <div className="toolbox-box"><ObjectPicture name="toolbox" size={200} /></div>
    </div>
  );
}
