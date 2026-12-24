// =============================================================
// tests/copy/layout.ts: what does not fit on a small screen
// =============================================================
// Runs inside the page and lists faults a person would see:
//   wide     something goes past the edge of the screen
//   cut      text that is cut off with nothing to show it ("…" is fine)
//   out      text that comes out of its own button or label
//   overlap  two texts on top of each other
//   small    a button or link under 24 x 24 pixels (WCAG 2.2, 2.5.8;
//            links inside a sentence are allowed)
// On purpose it knows nothing about our pages. A part that is meant to
// be wide scrolls by itself (overflow-x: auto) and is left alone.
// =============================================================
import type { Page } from "@playwright/test";

export interface Fault { kind: "wide" | "cut" | "out" | "overlap" | "small"; what: string; text: string; by: string }

export function findFaults(page: Page): Promise<Fault[]> {
  return page.evaluate(() => {
    const faults: Fault[] = [];
    const wide = document.documentElement.clientWidth;
    const name = (e: Element) => e.tagName.toLowerCase() + (typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\s+/)[0] : "");
    const words = (e: Element) => (e.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 60) || e.getAttribute("aria-label") || "";
    const add = (kind: Fault["kind"], e: Element, by: string) => {
      faults.push({ kind, what: `${e.parentElement ? name(e.parentElement) + " > " : ""}${name(e)}`, text: words(e), by });
      (e as HTMLElement).dataset.fault = kind;
    };
    const chain = (e: Element) => { const list: Element[] = []; for (let p = e.parentElement; p; p = p.parentElement) list.push(p); return list; };
    const seen = (e: Element) => {
      const r = e.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
      return ![e, ...chain(e)].some((p) => p.classList.contains("sr-only") || p.getAttribute("aria-hidden") === "true" || (p as HTMLElement).inert);
    };
    const clips  = (e: Element, axis: "X" | "Y") => ["hidden", "clip", "auto", "scroll"].includes(getComputedStyle(e)[`overflow${axis}`]);
    const inBody = (e: Element) => chain(e).filter((p) => p !== document.body && p !== document.documentElement);
    // The closed phone menu waits next to the screen, and does not make the page wider
    const parked = (e: Element) => { const f = [e, ...inBody(e)].find((p) => getComputedStyle(p).position === "fixed")?.getBoundingClientRect(); return !!f && (f.left >= wide || f.right <= 0 || f.top >= innerHeight || f.bottom <= 0); };
    // With a window open in front, only the window counts
    const front = [...document.querySelectorAll('[role=dialog][aria-modal=true]')].filter((e) => seen(e) && !parked(e)).pop() ?? document.body;
    const all = [...front.querySelectorAll("*")].filter((e) => !e.closest("svg, canvas, script, style, nextjs-portal") && seen(e) && !parked(e));

    // Past the edge. Only the outermost one is reported
    const past: Element[] = [];
    for (const e of all) {
      const r = e.getBoundingClientRect();
      if (r.right <= wide + 1 && r.left >= -1) continue;
      if (inBody(e).some((p) => clips(p, "X")) || past.some((p) => p.contains(e))) continue;
      past.push(e);
      add("wide", e, `${Math.round(Math.max(r.right - wide, -r.left))}px`);
    }

    // The visible pieces of text
    const texts: { e: Element; r: DOMRect }[] = [];
    const walk = document.createTreeWalker(front, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const node = walk.currentNode, e = node.parentElement!;
      if (!node.textContent?.trim() || e.closest("svg, script, style, option, nextjs-portal") || !seen(e) || parked(e)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) {
        if (r.width < 2) continue;
        const holder = [e, ...inBody(e)];
        const style  = getComputedStyle(e);
        // Cut: the nearest part that hides what is too much, unless it scrolls or shows "…"
        const box = holder.find((p) => clips(p, "X") || clips(p, "Y"));
        if (box) {
          const b = box.getBoundingClientRect(), s = getComputedStyle(box);
          const over = Math.max(["hidden", "clip"].includes(s.overflowX) ? Math.max(r.right - b.right, b.left - r.left) : 0,
                                ["hidden", "clip"].includes(s.overflowY) ? (r.bottom - b.bottom) - 3 : 0);
          const dots = s.textOverflow === "ellipsis" || s.webkitLineClamp !== "none" || style.webkitLineClamp !== "none";
          if (over > 2 && !dots && !(e as HTMLElement).dataset.fault) add("cut", e, `${Math.round(over)}px`);
          if (over > 2) continue;
        }
        // Scrolled out of its own box, so nobody sees it now
        if (inBody(e).some((p) => { const b = p.getBoundingClientRect(); return (clips(p, "Y") && (r.top >= b.bottom || r.bottom <= b.top)) || (clips(p, "X") && (r.left >= b.right || r.right <= b.left)); })) continue;
        const button = e.closest("button, a, [role=button]");
        if (button && getComputedStyle(button).display !== "inline") {
          const b = button.getBoundingClientRect();
          const over = Math.max(r.right - b.right, b.left - r.left);
          if (over > 2 && !(button as HTMLElement).dataset.fault) add("out", button, `${Math.round(over)}px`);
        }
        texts.push({ e, r });
      }
    }

    // On top of each other. Bars that stay in place while the page moves are meant to
    const layer = (e: Element) => [e, ...inBody(e)].find((p) => ["fixed", "sticky"].includes(getComputedStyle(p).position)) ?? null;
    const flat = texts.map((t) => ({ ...t, layer: layer(t.e) }));
    for (let i = 0; i < flat.length; i++) for (let j = i + 1; j < flat.length; j++) {
      const a = flat[i], b = flat[j];
      if (a.layer !== b.layer || a.e === b.e || a.e.contains(b.e) || b.e.contains(a.e)) continue;
      const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (x > 4 && y > 7 && !(b.e as HTMLElement).dataset.fault) add("overlap", b.e, `on "${words(a.e).slice(0, 30)}"`);
    }

    // Too small to press. A label around the box counts as part of it
    for (const e of all) {
      if (!e.matches("a[href], button, input:not([type=hidden]), select, textarea, [role=button]")) continue;
      if (e.matches("a") && getComputedStyle(e).display === "inline" && !e.querySelector("svg, img")) {
        const around = [...(e.parentElement?.childNodes ?? [])].some((n) => n !== e && n.nodeType === 3 && n.textContent!.trim().length > 1);
        if (around) continue;
      }
      const r = (e.matches("input[type=checkbox], input[type=radio]") && e.closest("label") || e).getBoundingClientRect();
      if (r.width < 23.5 || r.height < 23.5) {
        // Allowed when nothing else to press is within a circle of 24 pixels
        const mid = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        const near = all.some((o) => {
          if (o === e || o.contains(e) || e.contains(o) || !o.matches("a[href], button, input, select, [role=button]")) return false;
          const q = o.getBoundingClientRect();
          const dx = Math.max(q.left - mid.x, 0, mid.x - q.right), dy = Math.max(q.top - mid.y, 0, mid.y - q.bottom);
          return Math.hypot(dx, dy) < 12;
        });
        if (near || r.height < 16) add("small", e, `${Math.round(r.width)}x${Math.round(r.height)}`);
      }
    }
    return faults;
  });
}
