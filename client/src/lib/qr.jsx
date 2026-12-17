import React, { useMemo } from "react";
import qrcode from "qrcode-generator";

/** QR code rendered client-side as a crisp SVG (dark modules on a white quiet zone). */
export function QrCode({ text, label, className = "" }) {
  const { n, d } = useMemo(() => {
    const q = qrcode(0, "M");
    q.addData(text);
    q.make();
    const size = q.getModuleCount();
    let path = "";
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) if (q.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
    }
    return { n: size, d: path };
  }, [text]);
  return (
    <svg className={`qr ${className}`} viewBox={`-3 -3 ${n + 6} ${n + 6}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect x="-3" y="-3" width={n + 6} height={n + 6} rx="2" fill="#fff" />
      <path d={d} fill="#141026" />
    </svg>
  );
}
