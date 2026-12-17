// The Machine's reveal sequence on the big screen: when a clue's guesses arrive while we
// watch, searchlights sweep the table ("thinking"), then lock onto each pick before it flips.
// Until the sequence is done the screens show a masked board (pending picks unrevealed,
// the old turn, not yet ended), so scores, the turn and the result land card by card.
import { useEffect, useRef, useState } from "react";
import { clueKey } from "./game";
import { prefersReducedMotion } from "./motion";

export const THINK_MS = 1100;
export const SCAN_MS = 700;
export const FLIP_MS = 520;
const gapFor = (n) => (n > 4 ? 900 : 1250);

const IDLE = { fresh: null, n: 0, scanning: -1, flipped: 0, thinking: false, done: true, key: "" };

export function useRevealSequence(board) {
  const [seq, setSeq] = useState(IDLE);
  const prev = useRef(null);
  const key = clueKey(board);

  useEffect(() => {
    const before = prev.current;
    prev.current = key;
    // Only animate a clue that arrives while we watch (not the state on page load).
    if (!board || before === null || before === key || !before.startsWith(`${board.id}:`)) return setSeq(IDLE);
    const last = board.clues[board.clues.length - 1];
    if (!last || !last.guesses.length || prefersReducedMotion()) return setSeq(IDLE);
    const fresh = new Map(last.guesses.map((w, i) => [w, i]));
    const n = last.guesses.length;
    const gap = gapFor(n);
    const base = { fresh, n, key, done: false };
    setSeq({ ...base, scanning: -1, flipped: 0, thinking: true });
    const timers = [];
    for (let i = 0; i < n; i++) {
      const at = THINK_MS + i * gap;
      timers.push(setTimeout(() => setSeq({ ...base, scanning: i, flipped: i, thinking: false }), at));
      timers.push(setTimeout(() => setSeq({ ...base, scanning: -1, flipped: i + 1, thinking: false }), at + SCAN_MS));
    }
    const end = THINK_MS + (n - 1) * gap + SCAN_MS + FLIP_MS + 150;
    timers.push(setTimeout(() => setSeq({ ...IDLE, fresh, n, flipped: n, key }), end));
    return () => timers.forEach(clearTimeout);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // The render that first sees a new clue runs before the effect: mask it already, so the
  // result (turn, picks, scores) never flashes before the sequence starts.
  let live = seq.key === key ? seq : IDLE; // a stale sequence never masks a new board
  const before = prev.current;
  if (seq.key !== key && board && before !== null && before !== key && before.startsWith(`${board.id}:`)) {
    const last = board.clues[board.clues.length - 1];
    if (last?.guesses.length && !prefersReducedMotion()) {
      live = { fresh: new Map(last.guesses.map((w, i) => [w, i])), n: last.guesses.length, scanning: -1, flipped: 0, thinking: true, done: false, key };
    }
  }
  return { seq: live, view: maskBoard(board, live) };
}

/** The board as the room should see it right now (pending picks still face down). */
export function maskBoard(board, seq) {
  if (!board || seq.done || !seq.fresh) return board;
  const last = board.clues[board.clues.length - 1];
  const hidden = new Set([...seq.fresh].filter(([, i]) => i >= seq.flipped).map(([w]) => w));
  return {
    ...board,
    cards: board.cards.map((c) => (hidden.has(c.w) ? { ...c, revealed: false } : c)),
    clues: board.clues.map((c, i) => (i === board.clues.length - 1 ? { ...c, guesses: c.guesses.slice(0, seq.flipped) } : c)),
    ended: false,
    winner: null,
    turn: last ? last.team : board.turn,
    revealing: true,
  };
}
