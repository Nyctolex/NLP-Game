import React, { useEffect, useState } from "react";

/**
 * Clue + number entry. Sends {t:"clue", word, num, turn}; the turn id makes a double
 * Submit harmless. Used big on the representative's phone and compact on the display
 * (host fallback when a team has no connected representative).
 */
export default function ClueForm({ board, send, lastError, big = false, label = "Association" }) {
  const [word, setWord] = useState("");
  const [num, setNum] = useState(1);
  const [sending, setSending] = useState(false);
  const max = board ? board.cards.filter((c) => !c.revealed).length : 1;

  // A new turn (our clue was applied) clears the form; an error re-enables it.
  useEffect(() => {
    setSending(false);
    setWord("");
    setNum(1);
  }, [board?.turnId]);
  useEffect(() => setSending(false), [lastError]);

  const submit = (e) => {
    e.preventDefault();
    const w = word.trim();
    if (!w || sending || !board) return;
    if (send({ t: "clue", word: w, num, turn: board.turnId })) setSending(true);
  };
  const step = (d) => setNum((n) => Math.min(max, Math.max(1, n + d)));

  return (
    <form className={`clue-form ${big ? "big" : ""}`} onSubmit={submit}>
      <label className="field">
        <span>{label}</span>
        <input
          type="text"
          value={word}
          onChange={(e) => setWord(e.target.value.replace(/\s/g, ""))}
          placeholder="One word"
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="send"
          maxLength={40}
          disabled={sending}
          required
        />
      </label>
      <div className="field">
        <span id="num-label">Number of words with association</span>
        <div className="stepper" role="group" aria-labelledby="num-label">
          <button type="button" onClick={() => step(-1)} disabled={num <= 1 || sending} aria-label="One fewer">
            −
          </button>
          <output aria-live="polite">{num}</output>
          <button type="button" onClick={() => step(1)} disabled={num >= max || sending} aria-label="One more">
            +
          </button>
        </div>
      </div>
      <button className="btn submit" type="submit" disabled={!word.trim() || sending}>
        {sending ? "Sending…" : "Submit"}
      </button>
    </form>
  );
}
