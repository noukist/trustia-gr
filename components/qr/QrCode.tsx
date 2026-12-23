// =============================================================
// components/qr/QrCode.tsx
// =============================================================
// A QR code as SVG, made here: no outside service sees the address.
// Black on white on purpose. Old phones do not read light colours.
// =============================================================

import { renderSVG } from "uqr";

/** The picture itself, also for downloading. `ecc: "M"` still reads with a scratch on a printed card */
export function qrSvg(url: string): string {
  return renderSVG(url, { ecc: "M", border: 2, blackColor: "#000000", whiteColor: "#ffffff" });
}

export default function QrCode({ url, size = 200, label }: { url: string; size?: number | string; label: string }) {
  return (
    <div
      role="img"
      aria-label={label}
      style={{ width: size, height: size, borderRadius: "8px", overflow: "hidden", flexShrink: 0 }}
      // Only squares drawn by qrSvg, never text of a person
      dangerouslySetInnerHTML={{ __html: qrSvg(url).replace("<svg ", '<svg width="100%" height="100%" ') }}
    />
  );
}
