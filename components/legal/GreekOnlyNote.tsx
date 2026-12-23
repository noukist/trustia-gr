// =============================================================
// components/legal/GreekOnlyNote.tsx
// =============================================================
// On the English pages whose text exists only in Greek (terms,
// privacy): says so, instead of leaving the reader to wonder.
// =============================================================

export default function GreekOnlyNote({ locale }: { locale: string }) {
  if (locale !== "en") return null;
  return (
    <p lang="en" style={{ margin: "0 0 1.5rem", padding: "0.75rem 1rem", borderRadius: "10px", backgroundColor: "var(--color-primary-bg)", color: "var(--color-text)", fontSize: "0.9rem", lineHeight: 1.6 }}>
      This text is only available in Greek for now. If anything is unclear, write to us from the contact page and we will answer in English.
    </p>
  );
}
