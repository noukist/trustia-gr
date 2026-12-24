/// <reference types="react/canary" />
// =============================================================
// components/ui/Travels.tsx
// =============================================================
// What was pressed goes along to the next page: the tap of "Υδραυλικός"
// on the home page becomes the tap of the results and of the profile.
// The same `name` on two pages is all it takes. One element per name on a
// page. Browsers that cannot do it, and visitors who asked for less motion,
// simply get the next page.
// =============================================================

import { ViewTransition, type ReactNode } from "react";

export default function Travels({ name, children }: { name: string; children: ReactNode }) {
  return <ViewTransition name={name} share="travels" default="none">{children}</ViewTransition>;
}
