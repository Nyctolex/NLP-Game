import React from "react";
import { TypeBadge } from "./Icons";
import { holes, TYPE_LABEL } from "../lib/game";

const lengthClass = (w) => (w.length > 11 ? "xlong" : w.length > 8 ? "long" : "");

/**
 * The 5x5 tray of punch cards. Unrevealed cards are ivory card stock; revealed cards flip
 * over to a stamped face in their type's colour, with a pattern and a corner badge.
 * `seq` is the Machine's reveal sequence (which pick is being scanned, how many flipped).
 * `keyed` shows every card's owner badge (the key): every human sees it, only the Machine
 * guesses blind. `compact` is the phone layout.
 */
export default function Board({ board, seq, onCard, keyed = false, compact = false, thinking = false }) {
  if (!board) return <div className="board board-loading">Dealing the cards…</div>;
  const cls = ["board", compact ? "compact" : "", keyed ? "keyed" : "", thinking ? "thinking" : ""].join(" ");
  return (
    <div className={cls} role="grid" aria-label={keyed ? "Board with the key" : "Board"}>
      {board.cards.map((c, i) => {
        const order = seq?.fresh?.get(c.w);
        const fresh = order !== undefined;
        const scan = fresh && seq.scanning === order;
        const flip = fresh && c.revealed && order < seq.flipped;
        const label = c.revealed ? `${c.w}, ${TYPE_LABEL[c.type]}` : keyed ? `${c.w} (${TYPE_LABEL[c.type]})` : c.w;
        return (
          <button
            key={c.w}
            type="button"
            className={["card", c.revealed ? `is-revealed t-${c.type}` : "is-hidden", keyed ? `k-${c.type}` : "", scan ? "scan" : "", flip ? "flip" : "", lengthClass(c.w)].join(" ")}
            style={{ "--i": i, "--len": Math.max(c.w.length, 5) }}
            onClick={() => onCard?.(c)}
            aria-label={label}
          >
            <span className="card-inner">
              <span className="face front">
                {keyed && <TypeBadge type={c.type} />}
                <span className="holes" aria-hidden="true">
                  {holes(c.w).map((on, j) => (
                    <i key={j} className={on ? "on" : ""} />
                  ))}
                </span>
                <span className="card-word">{c.w}</span>
              </span>
              {c.revealed && (
                <span className="face back">
                  <span className="stamp">
                    <TypeBadge type={c.type} />
                    <span className="card-tag">{TYPE_LABEL[c.type]}</span>
                  </span>
                  <span className="card-word">{c.w}</span>
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
