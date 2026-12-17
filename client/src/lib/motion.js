// Motion helpers: reduced-motion preference, count-up numbers and phone haptics.
import { useEffect, useRef, useState } from "react";

export function prefersReducedMotion() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Short vibration on phones that support it (ignored elsewhere). */
export function buzz(pattern = 15) {
  try {
    if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(pattern);
  } catch {
    /* not allowed */
  }
}

/**
 * A number that counts to its new value (and reports `pop` while it changes), so score
 * changes read from across the room. Instant with reduced motion.
 */
export function useCountUp(value, ms = 650) {
  const [shown, setShown] = useState(value);
  const [pop, setPop] = useState(false);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (start === value) return;
    if (prefersReducedMotion()) return setShown(value);
    setPop(true);
    const t0 = performance.now();
    let raf;
    const tick = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      setShown(Math.round(start + (value - start) * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const t = setTimeout(() => setPop(false), ms + 250);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
      setShown(value);
    };
  }, [value, ms]);
  return { shown, pop };
}

/** Fires `fn(value, previous)` when `value` changes after the first render. */
export function useChange(value, fn) {
  const prev = useRef(value);
  useEffect(() => {
    const before = prev.current;
    prev.current = value;
    if (before !== value) fn(value, before);
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
}
