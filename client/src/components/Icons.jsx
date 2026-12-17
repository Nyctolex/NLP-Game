import React from "react";

// Shape per card type, so revealed cards and the key map never rely on colour alone:
// red = diamond, blue = circle, neutral = ring, assassin = cross.
export function TypeIcon({ type, className = "" }) {
  const common = { className: `type-icon ${className}`, viewBox: "0 0 20 20", "aria-hidden": true };
  switch (type) {
    case "red":
      return (
        <svg {...common}>
          <path d="M10 1.5 18.5 10 10 18.5 1.5 10Z" fill="currentColor" />
        </svg>
      );
    case "blue":
      return (
        <svg {...common}>
          <circle cx="10" cy="10" r="8" fill="currentColor" />
        </svg>
      );
    case "neutral":
      return (
        <svg {...common}>
          <circle cx="10" cy="10" r="6.5" fill="none" stroke="currentColor" strokeWidth="3" />
        </svg>
      );
    case "bomb":
      return (
        <svg {...common}>
          <path d="M4 4 16 16M16 4 4 16" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
        </svg>
      );
    default:
      return null;
  }
}
