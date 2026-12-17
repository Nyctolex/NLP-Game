import React, { useEffect } from "react";

export default function Modal({ open, onClose, title, children, className = "", back = false }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={`modal ${className}`} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" type="button" onClick={onClose} aria-label="Close">
          ×
        </button>
        {back && (
          <button className="back-link" type="button" onClick={onClose}>
            <span aria-hidden="true">←</span> Back
          </button>
        )}
        {title && <h2>{title}</h2>}
        {children}
      </div>
    </div>
  );
}

export function Rules() {
  return (
    <div className="rules">
      <p>
        Two teams, <b className="ink-red">Red</b> and <b className="ink-blue">Blue</b>, take turns giving the <b>computer</b> a
        one-word clue and a number.
      </p>
      <p>
        The computer reveals that many cards: the unrevealed words closest in meaning to the clue (GloVe word vectors). Then the
        turn passes to the other team.
      </p>
      <p>
        Each team has a <b>representative</b> with a phone (scan the team's code on the big screen). Only they type their team's
        clue, and only on their turn. The rest of the team talks it over looking at the big screen.
      </p>
      <p>
        Get all of your team's words revealed first. Steer the computer away from the other team's words, and above all from the{" "}
        <b>assassin</b>: revealing it loses the game.
      </p>
    </div>
  );
}
