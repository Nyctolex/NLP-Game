import React from "react";
import { TypeBadge, TypeIcon } from "./Icons";
import { FitText } from "../lib/fit";
import { TYPE_LABEL } from "../lib/game";

/**
 * The 5x5 felt table of word cards. Unrevealed cards are ivory with a foil edge; revealed
 * cards flip to a solid face in their type's colour (stripes for red and blue, ruled lines
 * for neutral, hazard black for the assassin) with a "PICK n" tag for the latest clue.
 * `seq` is the Machine's reveal sequence: searchlights sweep while it thinks, then lock
 * onto each pick before it flips. `keyed` puts the owner badge on every card (everyone in
 * the room sees the key; only the Machine guesses blind). `compact` is the phone layout.
 */
export default function Board({ board, seq, onCard, keyed = false, compact = false, thinking = false }) {
  if (!board) return <div className="board board-loading">Dealing the cards…</div>;
  const last = board.clues[board.clues.length - 1];
  const pickNo = new Map((last?.guesses ?? []).map((w, i) => [w, i + 1]));
  const revealing = !!seq && !seq.done && !!seq.fresh;
  let aim = -1;
  if (revealing && !thinking) {
    const target = seq.scanning >= 0 ? seq.scanning : seq.flipped - 1;
    aim = board.cards.findIndex((c) => seq.fresh.get(c.w) === target);
  }
  const cls = ["board", compact ? "compact" : "", keyed ? "keyed" : "", thinking ? "thinking" : ""].join(" ");
  return (
    <div className={cls} role="grid" aria-label={keyed ? "Board with the key" : "Board"}>
      {board.cards.map((c, i) => {
        const order = seq?.fresh?.get(c.w);
        const fresh = order !== undefined;
        const scan = fresh && seq.scanning === order;
        const flip = fresh && c.revealed && order < seq.flipped;
        const pick = c.revealed ? pickNo.get(c.w) : undefined;
        const hit = last && pick && c.type === last.team;
        const label = c.revealed ? `${c.w}, ${TYPE_LABEL[c.type]}` : keyed ? `${c.w} (${TYPE_LABEL[c.type]})` : c.w;
        return (
          <button
            key={c.w}
            type="button"
            className={["card", c.revealed ? `is-revealed t-${c.type}` : "is-hidden", keyed ? `k-${c.type}` : "", scan ? "scan" : "", flip ? "flip" : ""].join(" ")}
            style={{ "--i": i }}
            onClick={() => onCard?.(c)}
            aria-label={label}
          >
            <span className="card-inner">
              <span className="face front">
                {keyed && <TypeBadge type={c.type} />}
                <FitText className="card-word">{c.w}</FitText>
              </span>
              {c.revealed && (
                <span className="face back">
                  <TypeIcon type={c.type} className="mark" />
                  <TypeBadge type={c.type} />
                  {pick && !compact && <span className={`card-tag ${hit ? "" : "miss"}`}>Pick {pick}</span>}
                  <FitText className="card-word">{c.w}</FitText>
                </span>
              )}
            </span>
          </button>
        );
      })}
      {revealing && !compact && (
        <span
          className={`searchlight ${thinking ? "sweep" : aim >= 0 ? (seq.scanning >= 0 ? "lock" : "rest") : "off"}`}
          style={aim >= 0 ? { "--col": aim % 5, "--row": Math.floor(aim / 5) } : undefined}
          aria-hidden="true"
        >
          <i />
          {thinking && <i className="b2" />}
        </span>
      )}
    </div>
  );
}
