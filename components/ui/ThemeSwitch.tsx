// =============================================================
// components/ui/ThemeSwitch.tsx
// =============================================================
// The visitor's choice of a light or a dark page.
//
//   ThemeSwitch  three buttons: light, dark, like the device
//                (footer, menu of the phone, menu of the account)
//   ThemeButton  one button at the top of the page that turns to
//                the other of the two
//
// The choice is a cookie on this device, for one year, because the
// server reads it to draw the first screen (app/layout.tsx). It holds
// one word and nothing about the person.
// =============================================================

"use client";

import { useSyncExternalStore } from "react";
import { useLocale } from "next-intl";
import { Monitor, Moon, Sun } from "lucide-react";
import { THEME_MODE_COOKIE, parseThemeMode, type ThemeMode } from "@/lib/theme";

const CHANGED = "trustia:theme-mode";

function setMode(mode: ThemeMode) {
  document.documentElement.dataset.theme = mode;
  document.cookie = `${THEME_MODE_COOKIE}=${mode}; path=/; max-age=31536000; samesite=lax`;
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(run: () => void) {
  window.addEventListener(CHANGED, run);
  return () => window.removeEventListener(CHANGED, run);
}

const OPTIONS = [
  { mode: "light", Icon: Sun,     el: "Φωτεινό",         en: "Light" },
  { mode: "dark",  Icon: Moon,    el: "Σκούρο",          en: "Dark" },
  { mode: "auto",  Icon: Monitor, el: "Όπως η συσκευή",  en: "Same as device" },
] as const;

/** `onDark`: on the footer, which is dark in both themes */
export default function ThemeSwitch({ onDark = false }: { onDark?: boolean }) {
  const en   = useLocale() === "en";
  const mode = useSyncExternalStore(subscribe, () => parseThemeMode(document.documentElement.dataset.theme), () => null);

  return (
    <div role="group" aria-label={en ? "Appearance" : "Εμφάνιση"} className={onDark ? "theme-switch on-dark" : "theme-switch"}>
      {OPTIONS.map(({ mode: value, Icon, el, en: english }) => (
        <button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)}>
          <Icon size={15} aria-hidden="true" /> {en ? english : el}
        </button>
      ))}
    </div>
  );
}

/** The icon shows where the click leads; globals.css picks it, so it is right before React starts */
export function ThemeButton() {
  const en = useLocale() === "en";

  function turn() {
    const mode   = parseThemeMode(document.documentElement.dataset.theme);
    const isDark = mode === "dark" || (mode === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
    setMode(isDark ? "light" : "dark");
  }

  const label = en ? "Switch between light and dark" : "Αλλαγή σε φωτεινό ή σκούρο";
  return (
    <button type="button" className="theme-button" onClick={turn} aria-label={label} title={label}>
      <Moon size={18} className="theme-moon" aria-hidden="true" />
      <Sun size={18} className="theme-sun" aria-hidden="true" />
    </button>
  );
}
