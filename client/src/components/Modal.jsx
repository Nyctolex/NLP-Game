import React, { useEffect } from "react";
import { TypeBadge } from "./Icons";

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
      <ol className="rules-steps">
        <li>
          <b>Two teams, two phones.</b> <span className="ink-red">Red</span> and <span className="ink-blue">Blue</span> each pick a
          representative, who scans their team's code on the big screen. Every card carries a badge with its owner: everyone
          in the room sees it, only the Machine guesses blind.
        </li>
        <li>
          <b>Send a clue.</b> On your turn, talk it over, then your representative sends the Machine one word and a number.
        </li>
        <li>
          <b>The other team approves.</b> Their representative rejects a clue that's too close to a word on the board (the same
          root, or part of a word). A rejected team keeps its turn and sends a different word. The host can decide for a team
          without a phone.
        </li>
        <li>
          <b>The Machine guesses.</b> It flips that many cards, the words closest in meaning to the clue (GloVe word vectors), one
          by one. Then the turn passes.
        </li>
      </ol>
      <p>Reveal all of your team's words first. Steer the Machine away from the other team's words, and above all from the assassin: flipping it loses the game.</p>
      <ul className="rules-legend" aria-label="Card badges">
        <li>
          <TypeBadge type="red" /> Red team
        </li>
        <li>
          <TypeBadge type="blue" /> Blue team
        </li>
        <li>
          <TypeBadge type="neutral" /> Neutral
        </li>
        <li>
          <TypeBadge type="bomb" /> Assassin
        </li>
      </ul>
    </div>
  );
}
