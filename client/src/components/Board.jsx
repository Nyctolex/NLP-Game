import React from "react";
import { TypeIcon } from "./Icons";
import { TYPE_LABEL } from "../lib/game";

/**
 * The 5x5 word grid. Unrevealed cards are neutral slate; revealed cards fill with their
 * type colour and carry a shape + label (not colour alone). `fresh` maps the words the
 * computer just guessed to their reveal order, for a staggered reveal animation.
 */
export default function Board({ board, fresh, onCard }) {
  if (!board) return <div className="board board-loading">Dealing…</div>;
  return (
    <div className="board" role="grid" aria-label="Board">
      {board.cards.map((c) => {
        const order = fresh?.get(c.w);
        const cls = [
          "card",
          c.revealed ? `revealed t-${c.type}` : "hidden",
          order !== undefined ? "fresh" : "",
          c.w.length > 10 ? "xlong" : c.w.length > 9 ? "long" : "",
        ].join(" ");
        return (
          <button
            key={c.w}
            type="button"
            className={cls}
            style={order !== undefined ? { "--d": `${order * 650}ms` } : undefined}
            onClick={() => onCard?.(c)}
            aria-label={c.revealed ? `${c.w}, ${TYPE_LABEL[c.type]}` : c.w}
          >
            {c.revealed && (
              <span className="card-tag">
                <TypeIcon type={c.type} />
                {TYPE_LABEL[c.type]}
              </span>
            )}
            <span className="card-word">{c.w}</span>
          </button>
        );
      })}
    </div>
  );
}
