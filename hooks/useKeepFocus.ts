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
 * Something marked data-focus-first (with tabIndex -1) is preferred. Use it
 * where the first button acts at once: a key held a moment too long would
 * press that one as well.
 *
 * In a box with groups (role="group"), the group where the focus was comes first.
 *
 * @param state changes when the contents of the box change
 * @param ready false while an answer is awaited and the buttons are off
 */
export function useKeepFocus(box: RefObject<HTMLElement | null>, state: unknown, ready = true): void {
  const wasInside = useRef(false);
  const group = useRef<Element | null>(null);

  useEffect(() => {
    // On a slow phone somebody may already be in the box before this code has arrived
    wasInside.current = !!box.current?.contains(document.activeElement);
    const note = (e: FocusEvent) => {
      const at = e.target as Element;
      wasInside.current = !!box.current?.contains(at);
      group.current = at.closest("[role=group]");
    };
    document.addEventListener("focusin", note);
    // Reached with the keyboard before React had started: nobody told us then
    if (box.current?.contains(document.activeElement)) wasInside.current = true;
    return () => document.removeEventListener("focusin", note);
  }, [box]);

  useEffect(() => {
    const el = box.current;
    if (!el || !ready || !wasInside.current || document.activeElement !== document.body) return;
    const first = (area: Element) => area.querySelector<HTMLElement>("[data-focus-first]")
      ?? area.querySelector<HTMLElement>("input[type=radio]:checked:enabled") ?? area.querySelector<HTMLElement>(CAN_FOCUS);
    const near = group.current && el.contains(group.current) ? first(group.current) : null;
    const next = el.getAttribute("role") === "dialog" ? null : near ?? first(el);
    // A window, or a box with only an answer left to read
    if (!next) el.setAttribute("tabindex", "-1");
    (next ?? el).focus({ preventScroll: true });
  }, [box, state, ready]);
}
