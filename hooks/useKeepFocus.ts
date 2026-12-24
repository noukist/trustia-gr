// =============================================================
// hooks/useKeepFocus.ts
// =============================================================
// A pressed button that disappears (a photo removed, a form that opens in
// its place) takes the keyboard's place with it: the next Tab starts from
// the top of the page. This puts the focus back in the same box.
//
// It acts only when the focus was in the box and is now nowhere, so it
// never pulls anybody away from what they are doing. A window over the page
// gets the focus itself, not its first button: that one closes it. The rest
// of what a window needs is in useDialogFocus.
// =============================================================

"use client";

import { useEffect, useRef, type RefObject } from "react";

const CAN_FOCUS = "a[href], button:enabled, input:enabled:not([type=hidden]):not([hidden]), select:enabled, textarea:enabled";

/**
 * @param state changes when the contents of the box change
 * @param ready false while an answer is awaited and the buttons are off
 */
export function useKeepFocus(box: RefObject<HTMLElement | null>, state: unknown, ready = true): void {
  const wasInside = useRef(false);

  useEffect(() => {
    // On a slow phone somebody may already be in the box before this code has arrived
    wasInside.current = !!box.current?.contains(document.activeElement);
    const note = (e: FocusEvent) => { wasInside.current = !!box.current?.contains(e.target as Node); };
    document.addEventListener("focusin", note);
    // On a slow device somebody can be here before the page listens
    if (box.current?.contains(document.activeElement)) wasInside.current = true;
    return () => document.removeEventListener("focusin", note);
  }, [box]);

  useEffect(() => {
    const el = box.current;
    if (!el || !ready || !wasInside.current || document.activeElement !== document.body) return;
    const next = el.getAttribute("role") === "dialog" ? null : el.querySelector<HTMLElement>("input[type=radio]:checked:enabled") ?? el.querySelector<HTMLElement>(CAN_FOCUS);
    // A window, or a box with only an answer left to read
    if (!next) el.setAttribute("tabindex", "-1");
    (next ?? el).focus({ preventScroll: true });
  }, [box, state, ready]);
}
