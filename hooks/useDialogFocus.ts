// =============================================================
// hooks/useDialogFocus.ts
// =============================================================
// What a window over the page owes to people who use the keyboard or a
// screen reader:
//   • it takes the focus when it opens
//   • Tab goes round inside it, not to the page behind
//   • when it closes, the focus returns to the button that opened it
// Closing with Escape stays with each window: some ask first.
// =============================================================

"use client";

import { useLayoutEffect, type RefObject } from "react";

const CAN_FOCUS = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// A button that waits for an answer is disabled meanwhile and loses the focus,
// so by the time its window opens nothing has it. Remember who had it last.
let lastFocused: HTMLElement | null = null;
if (typeof document !== "undefined") document.addEventListener("focusin", (e) => { lastFocused = e.target as HTMLElement; });

export function useDialogFocus(dialog: RefObject<HTMLElement | null>, open = true): void {
  // Before the window is painted. A plain effect runs a moment later: a Tab in
  // between moved the focus on, and that other button got it back at the end
  useLayoutEffect(() => {
    const box = dialog.current;
    if (!open || !box) return;
    const opener  = document.activeElement === document.body ? lastFocused : document.activeElement as HTMLElement | null;
    // Read again on every press: the contents of a window change
    const targets = () => [...box.querySelectorAll<HTMLElement>(CAN_FOCUS)].filter((el) => el.getClientRects().length > 0);

    if (!box.contains(opener)) {
      box.setAttribute("tabindex", "-1"); // no ring on the window itself: see globals.css
      box.focus({ preventScroll: true });
    }

    function onKey(e: KeyboardEvent) {
      if (e.key !== "Tab" || !box) return;
      const all = targets();
      if (all.length === 0) { e.preventDefault(); return; }
      const first = all[0], last = all[all.length - 1], now = document.activeElement;
      const outside = !box.contains(now) || now === box;
      if (e.shiftKey ? outside || now === first : now === last || !box.contains(now)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [dialog, open]);
}
