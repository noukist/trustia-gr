// =============================================================
// components/home/GreeceMap.tsx
// =============================================================
// The 3D map of Greece with a lamp on every city that has
// professionals. Choosing a city, on the map or from the buttons next
// to it, shows who is there and links to the search for that place.
//
// The buttons work without 3D; the map is then simply left out.
// =============================================================

"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import DemoLabel from "@/components/ui/DemoLabel";
import { onPaletteChange, readObjectPalette, type ObjectPalette } from "@/lib/three/palette";

export interface MapCity {
  name:   string;
  lat:    number;
  lng:    number;
  count:  number;
  href:   string;
  people: { id: string; slug: string; name: string; work: string }[];
}

interface CityMapScene {
  select(index: number): void;
  setPalette(palette?: ObjectPalette): void;
  dispose(): void;
}

export default function GreeceMap({ cities }: { cities: MapCity[] }) {
  const t      = useTranslations("home");
  const frame  = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<(HTMLButtonElement | null)[]>([]);
  const scene  = useRef<CityMapScene | null>(null);
  // The city with the most professionals is open from the start
  const [chosen, setChosen] = useState(() => cities.reduce((best, c, i) => (c.count > cities[best].count ? i : best), 0));
  const [ready, setReady]   = useState(false);
  const [failed, setFailed] = useState(false);
  const city = cities[chosen];

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    let gone = false;
    const near = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) { setFailed(true); return; }
      try {
        const { createMap } = await import("@/lib/three/map");
        if (gone || !canvas.current) return;
        scene.current = createMap(canvas.current, {
          cities,
          palette: readObjectPalette(),
          still:   matchMedia("(prefers-reduced-motion: reduce)").matches,
          // Written straight to the elements: this runs on every frame of the opening
          onMove:  (points: number[][]) => points.forEach(([x, y], i) => {
            const label = labels.current[i];
            if (label) label.style.transform = `translate(${x}px, ${y}px)`;
          }),
        }) as CityMapScene;
        setReady(true);
      } catch (err) {
        console.warn("[GreeceMap] 3D not available, keeping the list:", err);
        if (!gone) setFailed(true);
      }
    }, { rootMargin: "700px 0px" });
    near.observe(el);
    const offPalette = onPaletteChange((p) => scene.current?.setPalette(p));
    return () => {
      offPalette();
      gone = true;
      near.disconnect();
      scene.current?.dispose();
      scene.current = null;
    };
  }, [cities]);

  useEffect(() => { scene.current?.select(chosen); }, [chosen, ready]);

  return (
    <section className="gmap">
      <style>{`
        .gmap { background: var(--color-deep); color: #fff; padding: 4.5rem 1.5rem; overflow: hidden; }
        .gmap-in { max-width: 1200px; margin: 0 auto; display: grid; gap: 1.5rem 2rem; align-items: center; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); }
        .gmap h2 { font-size: clamp(1.5rem, 3vw, 2.25rem); font-weight: 800; letter-spacing: -0.025em; line-height: 1.2; margin: 0 0 0.5rem; }
        .gmap-sub { margin: 0 0 1.25rem; line-height: 1.6; opacity: 0.86; }
        .gmap-cities { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1.25rem; }
        .gmap-cities button { min-height: 40px; padding: 0 0.875rem; border-radius: 999px; border: 1.5px solid rgba(255, 255, 255, 0.4); background: transparent; color: #fff; font: inherit; font-size: 0.875rem; font-weight: 600; cursor: pointer; }
        .gmap-cities button[aria-pressed="true"] { background: var(--color-bg-elevated); border-color: #fff; color: var(--color-heading); }
        .gmap-card { background: var(--color-bg-elevated); color: var(--color-text); border-radius: 14px; padding: 1.25rem; }
        .gmap-card h3 { font-size: 1.125rem; font-weight: 800; margin: 0 0 0.625rem; }
        .gmap-card ul { list-style: none; margin: 0 0 1rem; padding: 0; }
        .gmap-card li a { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 1rem; padding: 0.625rem 0; border-bottom: 1px solid var(--color-border); color: inherit; text-decoration: none; font-weight: 600; }
        .gmap-card li a:hover { color: var(--color-primary-text); }
        .gmap-card li b { min-width: 0; font-weight: inherit; overflow-wrap: anywhere; } /* a long name puts the trade on its own line */
        .gmap-card li i { font-style: normal; color: var(--color-text-muted); font-weight: 400; text-align: right; }
        .gmap-go { display: inline-block; padding: 0.6875rem 1.25rem; border-radius: 10px; background: var(--color-primary-fill); color: #fff; font-weight: 700; text-decoration: none; }
        .gmap-map { position: relative; aspect-ratio: 1.1; }
        .gmap-map canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
        .gmap-label { position: absolute; left: 0; top: 0; width: 44px; height: 44px; margin: -22px; padding: 0; border: 0; background: none; color: #fff; font: inherit; cursor: pointer; }
        .gmap-label span { position: absolute; left: 50%; bottom: 26px; transform: translateX(-50%); white-space: nowrap; font-size: 0.8125rem; font-weight: 700; text-shadow: 0 0 6px var(--color-deep), 0 0 2px var(--color-deep); }
        .gmap-label[data-on] { z-index: 1; }
        .gmap-label[data-on] span { padding: 0.25rem 0.625rem; border-radius: 999px; background: var(--color-bg-elevated); color: var(--color-heading); text-shadow: none; }
        .gmap a:focus-visible, .gmap button:focus-visible { outline: 3px solid var(--color-accent); outline-offset: 2px; }
        @media (max-width: 820px) {
          .gmap-in { grid-template-columns: minmax(0, 1fr); }
          .gmap-map { margin: 0 -1rem; }
          .gmap-label:not([data-on]) span { display: none; }
        }
      `}</style>

      <div className="gmap-in">
        <div>
          <h2>{t("mapTitle")}</h2>
          <p className="gmap-sub">{t("mapText")}</p>
          <div className="gmap-cities">
            {cities.map((c, i) => c.count > 0 && (
              <button key={c.name} type="button" aria-pressed={i === chosen} onClick={() => setChosen(i)}>{c.name}</button>
            ))}
          </div>
          <div className="gmap-card" aria-live="polite">
            <h3>{t("mapCount", { count: city.count, city: city.name })}</h3>
            <ul>
              {city.people.map((p) => (
                <li key={p.slug}><Link href={`/professional/${p.slug}`}><b>{p.name} <DemoLabel id={p.id} /></b><i>{p.work}</i></Link></li>
              ))}
            </ul>
            <Link href={city.href} className="gmap-go">{t("mapGo")}</Link>
          </div>
        </div>

        {!failed && (
          <div ref={frame} className="gmap-map">
            <canvas ref={canvas} aria-hidden="true" />
            {/* The same cities as the buttons above, so they are skipped by the keyboard */}
            {cities.map((c, i) => c.count > 0 && (
              <button key={c.name} ref={(el) => { labels.current[i] = el; }} type="button" tabIndex={-1} aria-hidden="true"
                className="gmap-label" data-on={i === chosen || undefined} onClick={() => setChosen(i)} style={{ visibility: ready ? "visible" : "hidden" }}>
                <span>{c.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
