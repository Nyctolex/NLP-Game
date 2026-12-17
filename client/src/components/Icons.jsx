import React from "react";

// One glyph per card type, so cards, badges and banners never rely on colour alone:
// red = diamond, blue = circle, neutral = ring, assassin = cross.
export function TypeIcon({ type, className = "" }) {
  const common = { className: `type-icon ${className}`, viewBox: "0 0 20 20", "aria-hidden": true };
  switch (type) {
    case "red":
      return (
        <svg {...common}>
          <path d="M10 1.2 18.8 10 10 18.8 1.2 10Z" fill="currentColor" />
        </svg>
      );
    case "blue":
      return (
        <svg {...common}>
          <circle cx="10" cy="10" r="8.4" fill="currentColor" />
        </svg>
      );
    case "neutral":
      return (
        <svg {...common}>
          <circle cx="10" cy="10" r="6.6" fill="none" stroke="currentColor" strokeWidth="3.2" />
        </svg>
      );
    case "bomb":
      return (
        <svg {...common}>
          <path d="M4 4 16 16M16 4 4 16" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" />
        </svg>
      );
    default:
      return null;
  }
}

/** The small corner badge on a card: the type's colour plus its glyph. */
export function TypeBadge({ type, className = "" }) {
  return (
    <span className={`badge b-${type} ${className}`} aria-hidden="true">
      <TypeIcon type={type} />
    </span>
  );
}

/** The Machine's indicator lamp (`state`: idle | busy | wait | off). */
export function Lamp({ state = "idle", className = "" }) {
  return <span className={`lamp lamp-${state} ${className}`} aria-hidden="true" />;
}
