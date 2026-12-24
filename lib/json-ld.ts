// =============================================================
// lib/json-ld.ts
// =============================================================
// Text for a <script type="application/ld+json"> tag.
//
// JSON.stringify leaves "<" as it is, so a professional who writes
// "</script><script>…" in the bio would close our tag and run their
// own code for every visitor. Written as \u003c it is the same JSON,
// but the browser never sees a tag in it.
// Use this for every such tag, never JSON.stringify alone.
// =============================================================

export function jsonLdText(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
