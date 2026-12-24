// =============================================================
// components/ui/ThemeSwitch.tsx
// =============================================================
// The visitor's choice of a light or a dark page.
//
//   ThemeButton  one button that turns to the other of the two.
//                Desktop: an icon at the top of the page.
//                Phone:   one row with a word, in the menu.
//
// There used to be three buttons (light, dark, like the device) in the
// menu and again in the footer. Nobody arrives to make that choice, so the
// page follows the device and this one button is the way to disagree.
// Turning back to what the device shows returns to "like the device",
// so a phone that goes dark in the evening is followed again.
//
// The choice is a cookie on this device, for one year, because the
// server reads it to draw the first screen (app/layout.tsx). It holds
// one word and nothing about the person.
// =============================================================

"use client";

import { useLocale } from "next-intl";
import { Moon, Sun } from "lucide-react";
import { THEME_MODE_COOKIE, parseThemeMode, type ThemeMode } from "@/lib/theme";

function setMode(mode: ThemeMode) {
  document.documentElement.dataset.theme = mode;
  document.cookie = `${THEME_MODE_COOKIE}=${mode}; path=/; max-age=31536000; samesite=lax`;
}

/**
 * The icon (and the word, with `withLabel`) shows where the click leads;
 * globals.css picks it, so it is right before React starts.
 */
export function ThemeButton({ withLabel = false }: { withLabel?: boolean }) {
  const en = useLocale() === "en";

  function turn() {
    const mode       = parseThemeMode(document.documentElement.dataset.theme);
    const deviceDark = matchMedia("(prefers-color-scheme: dark)").matches;
    const isDark     = mode === "dark" || (mode === "auto" && deviceDark);
    const wanted     = isDark ? "light" : "dark";
    // The same as the device: follow the device again, not a fixed choice
    setMode((wanted === "dark") === deviceDark ? "auto" : wanted);
  }

  const label = en ? "Switch between light and dark" : "Αλλαγή σε φωτεινό ή σκούρο";
  return (
    <button
      type="button"
      className={withLabel ? "theme-button with-label" : "theme-button"}
      onClick={turn}
      aria-label={withLabel ? undefined : label}
      title={withLabel ? undefined : label}
    >
      <Moon size={18} className="theme-moon" aria-hidden="true" />
      <Sun size={18} className="theme-sun" aria-hidden="true" />
      {withLabel && (
        <>
          <span className="theme-moon">{en ? "Dark page" : "Σκούρα σελίδα"}</span>
          <span className="theme-sun">{en ? "Light page" : "Φωτεινή σελίδα"}</span>
        </>
      )}
    </button>
  );
}
