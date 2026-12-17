import React, { useId } from "react";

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
          <circle cx="10" cy="10" r="6.4" fill="none" stroke="currentColor" strokeWidth="3.4" />
        </svg>
      );
    case "bomb":
      return (
        <svg {...common}>
          <path d="M4 4 16 16M16 4 4 16" stroke="currentColor" strokeWidth="3.8" strokeLinecap="round" />
        </svg>
      );
    default:
      return null;
  }
}

/** The small corner chip on a card: the type's colour, a gold rim and its glyph. */
export function TypeBadge({ type, className = "" }) {
  return (
    <span className={`badge b-${type} ${className}`} aria-hidden="true">
      <TypeIcon type={type} />
    </span>
  );
}

/** A poker chip with a number (scores, the clue's number). `tone`: red | blue | gold. */
export function Chip({ tone = "gold", children, className = "" }) {
  return (
    <span className={`pchip pc-${tone} ${className}`}>
      <span className="pchip-n">{children}</span>
    </span>
  );
}

// The Machine's eyelid for each mood (the eye is the almond M14 98 Q80 34 146 98 Q80 150 14 98).
const LID = {
  wide: "M14 98 Q80 34 146 98 Q80 26 14 98Z",
  alarm: "M14 98 Q80 34 146 98 Q80 26 14 98Z",
  sly: "M14 98 Q80 34 146 98 Q80 74 14 98Z",
  narrow: "M14 98 Q80 34 146 98 Q80 94 14 98Z",
  wink: "M14 98 Q80 34 146 98 Q80 150 14 98Z",
  off: "M14 98 Q80 34 146 98 Q80 150 14 98Z",
};
const LOWER = {
  narrow: "M14 98 Q80 150 146 98 Q80 112 14 98Z",
  wink: "M14 98 Q80 150 146 98 Q80 140 14 98Z",
};
const LOWER_OPEN = "M14 98 Q80 150 146 98 Q80 154 14 98Z";

/**
 * The Machine: a sly eye in a top hat and monocle (original art).
 * `mood`: sly (idle) | narrow (thinking) | wink (a hit) | alarm (a miss) | wide | off.
 */
export function MachineEye({ mood = "sly", className = "" }) {
  const id = useId().replace(/:/g, "");
  const lid = LID[mood] ?? LID.sly;
  const lower = LOWER[mood] ?? LOWER_OPEN;
  const iris = mood === "alarm" ? `url(#ira${id})` : `url(#ir${id})`;
  return (
    <svg className={`eye mood-${mood} ${className}`} viewBox="0 0 160 150" aria-hidden="true">
      <defs>
        <radialGradient id={`ir${id}`} cx=".5" cy=".5">
          <stop offset="0" stopColor="#fff" />
          <stop offset=".18" stopColor="#ff9be8" />
          <stop offset=".45" stopColor="#ff4fd8" />
          <stop offset=".75" stopColor="#7a1fa8" />
          <stop offset="1" stopColor="#2a0b4a" />
        </radialGradient>
        <radialGradient id={`ira${id}`} cx=".5" cy=".5">
          <stop offset="0" stopColor="#fff" />
          <stop offset=".2" stopColor="#ffb1a8" />
          <stop offset=".5" stopColor="#ff3346" />
          <stop offset="1" stopColor="#5c0510" />
        </radialGradient>
        <linearGradient id={`gd${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff0b8" />
          <stop offset=".5" stopColor="#f2c14e" />
          <stop offset="1" stopColor="#9a6a12" />
        </linearGradient>
        <clipPath id={`al${id}`}>
          <path d="M14 98 Q80 34 146 98 Q80 150 14 98Z" />
        </clipPath>
      </defs>
      <g className="eye-hat">
        <rect x="56" y="6" width="50" height="38" rx="4" fill="#141026" stroke={`url(#gd${id})`} strokeWidth="3" />
        <rect x="56" y="33" width="50" height="8" fill="#ff4fd8" />
        <rect x="40" y="42" width="82" height="9" rx="4.5" fill="#141026" stroke={`url(#gd${id})`} strokeWidth="3" transform="rotate(-6 81 46)" />
      </g>
      <path d="M14 98 Q80 34 146 98 Q80 150 14 98Z" fill="#fbf4e2" />
      <g clipPath={`url(#al${id})`}>
        <g className="eye-look">
          <circle className="eye-iris" cx="88" cy="98" r="30" fill={iris} />
          <circle cx="88" cy="98" r="30" fill="none" stroke="#f2c14e" strokeWidth="2" strokeDasharray="3 5" />
          <circle className="eye-pupil" cx="88" cy="98" r="11" fill="#141026" />
          <circle cx="96" cy="89" r="6" fill="#fff" />
        </g>
        <path className="eye-lower" d={lower} style={{ d: `path("${lower}")` }} fill="#2a1f66" />
        <path className="eye-lid" d={lid} style={{ d: `path("${lid}")` }} fill="#2a1f66" />
      </g>
      <path d="M14 98 Q80 34 146 98 Q80 150 14 98Z" fill="none" stroke={`url(#gd${id})`} strokeWidth="5" strokeLinejoin="round" />
      <circle className="eye-monocle" cx="88" cy="98" r="38" fill="none" stroke={`url(#gd${id})`} strokeWidth="5" />
      <path d="M120 120 q16 14 8 28" stroke={`url(#gd${id})`} strokeWidth="3" fill="none" />
      <path className="eye-rays" d="M6 70 l10 6 M154 70 l-10 6 M80 140 v8" stroke="#ff4fd8" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
