// =============================================================
// components/professionals/WorkbenchStory.tsx
// =============================================================
// An electrician who starts with an empty page. The workbench is a
// charcoal drawing with a sheet of paper in the middle; as customers
// write their reviews on the sheet, the colour comes to the bench.
//
// The words on the sheet are real text, so they are sharp and can be
// translated. The person and the reviews are made up, and the sheet
// says "Example". How it is painted: hooks/usePainting.ts.
// Pictures: public/img/bench/ (painted by a program).
// =============================================================

"use client";

import { useTranslations } from "next-intl";
import { Pause, Play, Star } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { pictureOf, usePainting, type Painting } from "@/hooks/usePainting";

const BENCH: Painting = {
  folder: "bench",
  seconds: [4.5, 5],
  soft: [0.02, 0.02],
  focus: () => 0.5, // the sheet is in the middle of the picture
};
const LAST = BENCH.seconds.length;

/** Five stars, filled up to the rating */
function Stars({ rating, label }: { rating: number; label: string }) {
  return (
    <span className="bench-stars" role="img" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} aria-hidden data-on={n <= Math.round(rating)} />)}
    </span>
  );
}

export default function WorkbenchStory() {
  const t = useTranslations("professionals");
  const { frame, canvas, progress, drawn, playing, play, stop, go, show, onKeyDown } = usePainting(BENCH);

  // The words arrive when most of the paint of that moment is there
  const now   = Math.min(LAST, Math.floor(progress + 0.4));
  const still = Math.round(progress);

  return (
    <div className="room bench">
      <div className="room-frame" ref={frame}>
        {!drawn && (
          <picture>
            <source media="(max-width: 900px)" srcSet={pictureOf(BENCH, still, true)} />
            <img src={pictureOf(BENCH, still, false)} alt="" loading="lazy" decoding="async" width={1440} height={900} />
          </picture>
        )}
        <canvas ref={canvas} aria-hidden="true" hidden={!drawn} />

        {/* The sheet of paper: always dark ink on light paper, in both themes */}
        <div className="bench-sheet">
          <div className="bench-page">
            <p className="bench-example">{t("benchExample")}</p>
            <p className="bench-name">{t("benchName")}</p>
            <p className="bench-trade">{t("benchTrade")}</p>
            {now === 0 ? (
              <>
                <p className="bench-none">{t("benchNone")}</p>
                <p className="bench-empty">{t("benchEmpty")}</p>
              </>
            ) : (
              <>
                <p className="bench-rating" key={now}>
                  <strong>{t(`benchRating${now}`)}</strong>
                  <Stars rating={5} label={t("benchStars", { rating: t(`benchRating${now}`) })} />
                  <span>{t(`benchCount${now}`)}</span>
                </p>
                <blockquote>
                  <p>{t("benchQuote1")}</p>
                  <footer>{t("benchBy1")}</footer>
                </blockquote>
                {now === 2 && (
                  <blockquote>
                    <p>{t("benchQuote2")}</p>
                    <footer>{t("benchBy2")}</footer>
                  </blockquote>
                )}
              </>
            )}
          </div>
        </div>

        <input
          type="range" min={0} max={LAST} step={0.01} value={progress}
          aria-label={t("benchSlider")} aria-valuetext={t(`benchStage${now}`)}
          onPointerDown={stop}
          onKeyDown={onKeyDown}
          onChange={(e) => { stop(); show(Number(e.target.value)); }}
        />
        {drawn && (
          <button type="button" className="room-play" onClick={() => (playing ? stop() : play())} aria-label={t(playing ? "benchPause" : "benchPlay")}>
            {playing ? <Pause size={20} aria-hidden /> : <Play size={20} aria-hidden />}
          </button>
        )}
      </div>

      <ol className="room-stages" style={{ "--at": progress / LAST, "--n": LAST + 1 } as React.CSSProperties}>
        {[0, 1, 2].map((i) => (
          <li key={i}>
            <button type="button" aria-current={i === now ? "step" : undefined} data-done={progress >= i - 0.02} onClick={() => go(i)}>
              {t(`benchStage${i}`)}
            </button>
          </li>
        ))}
      </ol>

      <div className="room-said">
        <p>{t(`benchText${now}`)}</p>
        <Link href="/register/professional">{t("benchLink")}</Link>
      </div>
    </div>
  );
}
