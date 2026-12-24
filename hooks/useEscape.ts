// =============================================================
// hooks/useEscape.ts
// =============================================================
// Escape closes a window over the page. Not while a photo is open large on
// top of it: that Escape is for the photo, and the browser closes it.
// =============================================================

"use client";

import { useEffect } from "react";

export function useEscape(onClose: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
}
