// =============================================================
// components/ui/KeepEarlyTyping.tsx
// =============================================================
// On a slow phone the fields of a page can be used before its code has
// loaded. The browser keeps what was typed (or filled in by itself), but
// React never heard about it: the text looks right, and the button then
// works with empty fields.
//
// Put this inside a <form>. Once the page is ready it tells React what the
// fields hold. It draws nothing.
//
// Only for forms that start empty. Where fields start with saved values
// React writes over them, so there the form waits: see ProfileEditor.
// =============================================================
"use client";

import { useEffect, useRef } from "react";

export default function KeepEarlyTyping() {
  const here = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    for (const field of here.current?.closest("form")?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea") ?? []) {
      if (field instanceof HTMLInputElement && field.type === "checkbox") {
        // Two presses end where they began, and React hears the second one
        if (field.checked) { field.click(); field.click(); }
        continue;
      }
      const text = field.value;
      if (!text || ["radio", "file", "hidden", "submit"].includes(field.type)) continue;
      // React ignores an event that brings the text it already saw in the field.
      // The setter of the browser itself goes past that memory, so: empty, then back
      const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const write = Object.getOwnPropertyDescriptor(proto, "value")!.set!;
      for (const value of ["", text]) {
        write.call(field, value);
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  }, []);
  return <span ref={here} hidden />;
}
