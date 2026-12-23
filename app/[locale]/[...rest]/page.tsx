// =============================================================
// app/[locale]/[...rest]/page.tsx
// =============================================================
// Any address no other page answers. Without this file Next.js shows
// its own bare English 404; with it the visitor gets ours, with the
// menu and in their language (app/[locale]/not-found.tsx).
// =============================================================

import { notFound } from "next/navigation";

export default function UnknownPage() {
  notFound();
}
