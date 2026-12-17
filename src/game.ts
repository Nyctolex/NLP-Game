// Pure Codenames-vs-the-computer rules (ported from the legacy React App.js).
import { boardColours, type CardType, type DeckEntry, type Team } from "./deck";
import { cosine, rankClosest, vecFromBase64 } from "./vectors";

export interface Card { w: string; d: string[]; v: string; type: CardType; revealed: boolean }
export interface Clue { team: Team; word: string; num: number; by: string; guesses: string[]; at: number }
export interface Pending { team: Team; word: string; num: number; by: string; byName: string; v: string }
export interface Board {
  id: number;
  cards: Card[];
  starting: Team;
  turn: Team;
  ended: boolean;
  winner: Team | null;
  endingReason: string;
  clues: Clue[];
  pending: Pending | null;
}

export const other = (t: Team): Team => (t === "red" ? "blue" : "red");

export function newBoard(id: number, words: DeckEntry[], rand: () => number = Math.random): Board {
  if (words.length !== 25) throw new Error("a board needs 25 words");
  const starting: Team = rand() < 0.5 ? "red" : "blue";
  const colours = boardColours(starting, rand);
  return {
    id,
    cards: words.map((e, i) => ({ w: e.w, d: e.d, v: e.v, type: colours[i], revealed: false })),
    starting,
    turn: starting,
    ended: false,
    winner: null,
    endingReason: "",
    clues: [],
    pending: null,
  };
}

export function remaining(board: Board, team: Team): number {
  return board.cards.filter((c) => c.type === team && !c.revealed).length;
}

/** Validation shared by propose/confirm. Returns an error message or null. */
export function clueError(board: Board, word: string, num: number): string | null {
  if (board.ended) return "This board is over. Ask the host for a new board.";
  const unrevealed = board.cards.filter((c) => !c.revealed).length;
  if (!Number.isInteger(num) || num < 1 || num > unrevealed) return `Number must be between 1 and ${unrevealed}.`;
  if (board.cards.some((c) => !c.revealed && c.w === word)) return "The clue can't be a word on the board.";
  return null;
}

/**
 * The computer guesses: rank unrevealed cards by cosine similarity to the clue and
 * reveal the `num` closest, best first (legacy behaviour reveals all of them). A bomb
 * ends the game immediately; otherwise the turn passes to the other team.
 */
export function applyClue(board: Board, clue: Pending, at = Date.now()): Board {
  const cvec = vecFromBase64(clue.v);
  const open = board.cards.filter((c) => !c.revealed).map((c) => ({ word: c.w, vec: vecFromBase64(c.v) }));
  const picks = rankClosest(cvec, open, clue.num);
  const cards = board.cards.map((c) => ({ ...c }));
  const guesses: string[] = [];
  let ended = false, winner: Team | null = null, endingReason = "";
  for (const w of picks) {
    const card = cards.find((c) => c.w === w)!;
    card.revealed = true;
    guesses.push(w);
    const b = { ...board, cards };
    if (card.type === "bomb") {
      ended = true;
      winner = other(clue.team);
      endingReason = `Bomb had been revealed, ${winner} is the winner`;
      break;
    }
    // Revealing a team's last card wins it for that team (even if it is the other team's card).
    for (const t of [clue.team, other(clue.team)] as Team[]) {
      if (remaining(b, t) === 0) {
        ended = true;
        winner = t;
        endingReason = `Team ${t === "red" ? "Red" : "Blue"} had won!`;
        break;
      }
    }
    if (ended) break;
  }
  return {
    ...board,
    cards,
    ended,
    winner,
    endingReason,
    pending: null,
    turn: ended ? board.turn : other(board.turn),
    clues: [...board.clues, { team: clue.team, word: clue.word, num: clue.num, by: clue.byName, guesses, at }],
  };
}

/** For debugging/tests: similarity of a clue to every card. */
export function similarities(board: Board, clueV: string): { w: string; s: number }[] {
  const cv = vecFromBase64(clueV);
  return board.cards.map((c) => ({ w: c.w, s: cosine(cv, vecFromBase64(c.v)) }));
}
