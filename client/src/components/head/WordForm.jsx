import React, { useState } from "react";
import "./wordForm.css";
import { motion } from "framer-motion";

const teamName = (t) => (t === "red" ? "Red" : "Blue");

// Clue form. In a room the clue is proposed first, then a team mate (or the host)
// sends it to the computer, which reveals the closest cards.
const WordForm = (props) => {
  const { board, me, isHost, send } = props;
  const [word, setWord] = useState("");
  const [num, setNum] = useState("1");

  const myTurn = !!board && !board.ended && (isHost || (me && me.team === board.turn));
  const pending = board?.pending;
  const canAct = pending && (isHost || (me && me.team === pending.team));

  const handleSubmit = (event) => {
    event.preventDefault();
    if (send({ t: "propose", word, num: Number(num) })) {
      setWord("");
      setNum("1");
    }
  };

  const last = board?.clues?.[board.clues.length - 1];

  return (
    <div className="form-container top-left-background top-right-background">
      {board && !board.ended && <div className={`turn-label ${board.turn}-text`}>Team {teamName(board.turn)}'s turn</div>}
      {pending ? (
        <div className="pending-clue">
          <div>
            {pending.byName} proposes <b>{pending.word}</b> for {pending.num}
          </div>
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            disabled={!canAct || !props.gameState.activated}
            className="form-button"
            type="button"
            onClick={() => send({ t: "confirm" })}
          >
            Send to computer
          </motion.button>
          <button className="link-button" disabled={!canAct} type="button" onClick={() => send({ t: "cancel" })}>
            Cancel
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <label>Assosiation:</label>
          <input
            className="input-box"
            type="text"
            required="required"
            value={word}
            onChange={(e) => setWord(e.target.value)}
            placeholder="Enter a word"
            autoCapitalize="none"
            autoComplete="off"
            disabled={!myTurn}
          />
          <br />
          <label>Number of words with assosiation:</label>

          <input
            className="input-box"
            type="number"
            value={num}
            onChange={(e) => setNum(e.target.value)}
            placeholder="1"
            min="1"
            max="24"
            disabled={!myTurn}
          />
          <br />

          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            disabled={!props.gameState.activated || !myTurn}
            className="form-button"
            type="submit"
          >
            Submit
          </motion.button>
          {board && !board.ended && !myTurn && <div className="hint">{me ? "Waiting for the other team" : "Join a team to play"}</div>}
        </form>
      )}
      {last && (
        <div className="last-clue">
          Last: {teamName(last.team)} "{last.word}" {last.num} → {last.guesses.join(", ") || "—"}
        </div>
      )}
    </div>
  );
};

export default WordForm;
