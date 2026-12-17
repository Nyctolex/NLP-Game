import React, { useLayoutEffect, useRef } from "react";

// Fits one line of text to its box: a long word first gets a slight horizontal squeeze
// (down to SQUEEZE), and only then a smaller size, never below the box's `--wmin` (a
// registered <length>, e.g. 3.2vh on the TV), squeezing further if it still doesn't fit.
const SQUEEZE = 0.8;

function fit(el) {
  const box = el.parentElement;
  if (!box) return;
  el.style.fontSize = "";
  el.style.transform = "";
  const cs = getComputedStyle(box);
  const avail = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const w = el.offsetWidth;
  if (!w || !avail || w <= avail) return;
  const r = avail / w;
  if (r >= SQUEEZE) {
    el.style.transform = `scaleX(${r.toFixed(3)})`;
    return;
  }
  const own = getComputedStyle(el);
  const fs = parseFloat(own.fontSize);
  const min = parseFloat(own.getPropertyValue("--wmin")) || 0;
  const size = Math.min(fs, Math.max(min, (fs * r) / SQUEEZE));
  el.style.fontSize = `${size}px`;
  el.style.transform = `scaleX(${Math.min(1, avail / ((w * size) / fs)).toFixed(3)})`;
}

export function FitText({ children, className = "" }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el?.parentElement) return;
    let raf = 0;
    const run = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => fit(el));
    };
    fit(el);
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(run) : null;
    ro?.observe(el.parentElement);
    document.fonts?.ready.then(run);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [children]);
  return (
    <span ref={ref} className={`fit ${className}`}>
      {children}
    </span>
  );
}
