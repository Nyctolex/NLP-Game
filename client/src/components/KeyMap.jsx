import React from "react";
import { TypeIcon } from "./Icons";
import { TYPE_LABEL } from "../lib/game";

/**
 * The key: every card's type, laid out like the board. Revealed cells are dimmed and
 * ticked. `words` shows the words too (the representative's spymaster view).
 */
export default function KeyMap({ board, words = false, title = "Key" }) {
  if (!board) return null;
  return (
    <section className={`keymap ${words ? "with-words" : ""}`} aria-label={title}>
      <div className="keymap-title">{title}</div>
      <div className="keymap-grid">
        {board.cards.map((c) => (
          <div key={c.w} className={`key k-${c.type} ${c.revealed ? "done" : ""}`} title={`${c.w}: ${TYPE_LABEL[c.type]}${c.revealed ? " (revealed)" : ""}`}>
            <TypeIcon type={c.type} />
            {words && <span className="key-word">{c.w}</span>}
          </div>
        ))}
      </div>
      <div className="keymap-legend">
        {["red", "blue", "neutral", "bomb"].map((t) => (
          <span key={t} className={`legend l-${t}`}>
            <TypeIcon type={t} /> {TYPE_LABEL[t]}
          </span>
        ))}
      </div>
    </section>
  );
}
