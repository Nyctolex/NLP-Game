// Small display helpers shared by the views.
export const GAME_NAME = "Codenames vs The Machine";
export const TEAM_NAME = { red: "Red", blue: "Blue" };
export const TYPE_LABEL = { red: "Red", blue: "Blue", neutral: "Neutral", bomb: "Assassin" };
export const other = (t) => (t === "red" ? "blue" : "red");

export function wordsLeft(board, team) {
  return board ? board.cards.filter((c) => c.type === team && !c.revealed).length : 0;
}

export function repLink(code, team, token) {
  return `${location.origin}/codenames/room/${code}#rep=${team}.${token}`;
}
export function watchLink(code) {
  return `${location.origin}/join/${code}`;
}
/** Shorter text for under a QR code (no scheme). */
export const prettyLink = (url) => url.replace(/^https?:\/\//, "");

/** `#rep=red.<token>` in the URL, if any. */
export function repFragment() {
  const m = location.hash.match(/^#rep=(red|blue)\.([A-Za-z0-9_-]{4,64})$/);
  return m ? { team: m[1], token: m[2] } : null;
}
export function clearFragment() {
  history.replaceState(null, "", location.pathname + location.search);
}

/** Is the latest clue new since the previous render (so its guesses should animate)? */
export const clueKey = (board) => (board ? `${board.id}:${board.clues.length}` : "");

/** Why the board ended, in plain words (the server's reason text is terse). */
export function endReason(board) {
  if (!board?.ended) return "";
  const bomb = board.cards.some((c) => c.type === "bomb" && c.revealed);
  const last = board.clues[board.clues.length - 1];
  if (bomb && last) return `${TEAM_NAME[last.team]}'s clue “${last.word}” hit the assassin.`;
  return `All of ${TEAM_NAME[board.winner]}'s words are revealed.`;
}

/** The clue waiting for approval on the current turn, if any. */
export function pendingClue(state) {
  const p = state?.pending;
  return p && state.board && p.turn === state.board.turnId && !state.board.ended ? p : null;
}
/** The last rejected clue of the current turn, if any (and nothing new is pending). */
export function rejectedClue(state) {
  const r = state?.rejected;
  return r && state.board && r.turn === state.board.turnId && !state.board.ended && !pendingClue(state) ? r : null;
}
export const rejectedBy = (r) => (r.by === "host" ? "the host" : TEAM_NAME[r.by]);

/** Punched-slot pattern for a word's card (stable per word): 14 columns, on/off. */
export function holes(word) {
  let h = 2166136261;
  for (const ch of word) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return Array.from({ length: 14 }, (_, i) => ((h >>> i) & 1) === 1 || ((h >>> (i + 14)) & 3) === 0);
}
