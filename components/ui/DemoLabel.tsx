// =============================================================
// components/ui/DemoLabel.tsx
// =============================================================
// A small "Demo" next to the name of a made-up professional, so that
// nobody takes the person or the reviews for real. Shows nothing for
// real professionals. Who is made up: lib/demo.ts.
// =============================================================

import { isDemoProfessional } from "@/lib/demo";
import { useSay } from "@/lib/say";

export default function DemoLabel({ id }: { id: string }) {
  const say = useSay();
  if (!isDemoProfessional(id)) return null;
  const meaning = say("Φανταστικό προφίλ για επίδειξη", "Made-up profile, for demonstration");
  return (
    <span
      title={meaning}
      style={{
        display: "inline-block", flexShrink: 0, padding: "0.1rem 0.45rem", borderRadius: "6px",
        border: "1px solid var(--color-border-strong)", backgroundColor: "var(--color-bg-light)", color: "var(--color-text)",
        fontSize: "0.7rem", fontWeight: 600, lineHeight: 1.4, whiteSpace: "nowrap", verticalAlign: "middle",
      }}
    >
      Demo
      {/* The rest is for screen readers: a title alone is not always read out */}
      <span className="sr-only">: {meaning}</span>
    </span>
  );
}
