// =============================================================
// components/home/OpeningHouse.tsx
// =============================================================
// A house that opens while the visitor scrolls. Each room is one
// trade, with a link to the professionals who do that work.
//
// The section is tall and its content is pinned, so the scroll
// position decides which room is shown. three.js loads only when the
// section is about to come into view.
//
// Without 3D (old device, data saver, reduced motion) the section
// becomes an ordinary list with the same texts and links.
// =============================================================

"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import ObjectPicture from "@/components/three/ObjectPicture";
import { onPaletteChange, readObjectPalette, type ObjectPalette } from "@/lib/three/palette";
import type { Season } from "@/lib/graphics";

/** One stop of the camera each, in the order of the rooms in lib/three/house.js */
const STOPS = [
  { key: "Closed" },
  { key: "Bath",    category: "plumber",       object: "plumber" },
  { key: "Living",  category: "electrician",   object: "electrician" },
  { key: "Bedroom", category: "painter",       object: "painter" },
  { key: "Beauty",  category: "makeup-artist", object: "makeup" },
  { key: "Garden",  category: "gardening",     object: "gardener" },
  { key: "Night" },
] as const;
const LAST = STOPS.length - 1;

interface House {
  set(position: number, jump?: boolean): void;
  setPalette(palette?: ObjectPalette): void;
  dispose(): void;
}

/** The sky behind the house at Christmas: dusk, so that snow and lights show */
const DUSK = 90;

export default function OpeningHouse({ season }: { season: Season }) {
  const t       = useTranslations("home");
  const section = useRef<HTMLElement>(null);
  const canvas  = useRef<HTMLCanvasElement>(null);
  const [stop, setStop]   = useState(0);   // which caption is shown; -1 between rooms
  const [plain, setPlain] = useState(false);

  useEffect(() => {
    const el = section.current;
    if (!el) return;
    let house: House | null = null;
    let gone = false;

    function walk(jump = false) {
      if (!house || !el) return;
      const box      = el.getBoundingClientRect();
      const position = Math.min(1, Math.max(0, -box.top / (box.height - window.innerHeight))) * LAST;
      const nearest  = Math.round(position);
      house.set(position, jump);
      setStop(Math.abs(position - nearest) < 0.4 ? nearest : -1);
      // The sky darkens with the last stop
      el.style.setProperty("--night", `${Math.max(season === "christmas" ? DUSK : 0, Math.round(((position - LAST + 0.4) / 0.4) * 100))}%`);
    }
    const onScroll = () => walk();

    const near = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      const saver = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
      if (saver || matchMedia("(prefers-reduced-motion: reduce)").matches) { setPlain(true); return; }
      try {
        const { createHouse } = await import("@/lib/three/house");
        if (gone || !canvas.current) return;
        house = createHouse(canvas.current, { palette: readObjectPalette(), season }) as House;
        walk(true);
        window.addEventListener("scroll", onScroll, { passive: true });
        window.addEventListener("resize", onScroll);
      } catch (err) {
        console.warn("[OpeningHouse] 3D not available, showing the list:", err);
        if (!gone) setPlain(true);
      }
    }, { rootMargin: "1200px 0px" });
    near.observe(el);
    const offPalette = onPaletteChange((p) => house?.setPalette(p));

    return () => {
      offPalette();
      gone = true;
      near.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      house?.dispose();
    };
  }, [season]);

  // The first and the last caption have a wish of the season
  const own = (key: string, part: "Title" | "Text") =>
    season !== "none" && (key === "Closed" || key === "Night")
      ? `house${key}${part}_${season}`
      : `house${key}${part}`;

  return (
    <section id="house" ref={section} className={plain ? "house house-plain" : "house"}
      style={{ "--night": season === "christmas" ? `${DUSK}%` : "0%" } as CSSProperties} aria-label={t(own("Closed", "Title"))}>
      <style>{`
        .house { position: relative; height: 640vh; background: color-mix(in srgb, var(--color-deep) var(--night, 0%), var(--color-primary-bg)); }
        .house-stage { position: sticky; top: 64px; height: calc(100vh - 64px); height: calc(100svh - 64px); overflow: hidden; }
        .house-stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
        .house-caps { position: relative; max-width: 1200px; height: 100%; margin: 0 auto; }
        .house-cap { background: var(--color-bg-elevated); color: var(--color-text); border-radius: 14px; padding: 1.5rem; }
        .house-stage .house-cap { position: absolute; left: 1.5rem; top: 50%; width: min(350px, calc(100% - 3rem)); transform: translateY(-50%);
          opacity: 0; visibility: hidden; transition: opacity 0.25s, visibility 0.25s; }
        .house-stage .house-cap[data-on] { opacity: 1; visibility: visible; }
        .house-cap h2, .house-cap h3 { font-size: clamp(1.5rem, 2.6vw, 2rem); font-weight: 800; letter-spacing: -0.025em; line-height: 1.2; margin: 0 0 0.375rem; }
        .house-cap p { margin: 0; line-height: 1.6; color: var(--color-text-muted); }
        .house-cap a { display: inline-block; margin-top: 1rem; padding: 0.6875rem 1.25rem; border-radius: 10px; background: var(--color-primary-fill); color: #fff; font-weight: 700; text-decoration: none; }
        .house-skip { position: absolute; z-index: 1; right: 1rem; top: 1rem; padding: 0.5rem 0.875rem; border-radius: 999px; background: var(--color-bg-elevated); color: var(--color-text); font-size: 0.875rem; font-weight: 600; text-decoration: none; }
        .house a:focus-visible { outline: 3px solid var(--color-accent); outline-offset: 2px; }
        .house-plain { height: auto; padding: 4.5rem 1.5rem; }
        .house-list { max-width: 1200px; margin: 0 auto; display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); }
        .house-list h3 { font-size: 1.25rem; margin-top: 0.75rem; }
        @media (max-width: 820px) {
          .house { height: 560vh; }
          .house-plain { height: auto; }
          .house-stage .house-cap { top: auto; bottom: 1.25rem; left: 1rem; width: calc(100% - 2rem); transform: none; padding: 1rem 1.125rem; }
          .house-cap a { margin-top: 0.75rem; }
        }
      `}</style>

      {plain ? (
        <div className="house-list">
          {STOPS.map((s) => "category" in s && (
            <div key={s.key} className="house-cap">
              <ObjectPicture name={s.object} size={96} />
              <h3>{t(`house${s.key}Title`)}</h3>
              <p>{t(`house${s.key}Text`)}</p>
              <Link href={`/services?category=${s.category}`}>{t(`house${s.key}Link`)}</Link>
            </div>
          ))}
        </div>
      ) : (
        <div className="house-stage">
          <canvas ref={canvas} aria-hidden="true" />
          <a href="#for-professionals" className="house-skip">{t("houseSkip")}</a>
          <div className="house-caps">
            {STOPS.map((s, i) => (
              <div key={s.key} className="house-cap" data-on={stop === i || undefined}>
                <h2>{t(own(s.key, "Title"))}</h2>
                <p>{t(own(s.key, "Text"))}</p>
                {"category" in s && <Link href={`/services?category=${s.category}`}>{t(`house${s.key}Link`)}</Link>}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
