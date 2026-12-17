import React, { useEffect, useRef, useState } from "react";
import Board from "./Board";
import KeyMap from "./KeyMap";
import ClueForm from "./ClueForm";
import JoinPanel from "./JoinPanel";
import Modal, { Rules } from "./Modal";
import { TypeIcon } from "./Icons";
import { AllGames, HostSignIn } from "./Nav";
import { clueKey, endReason, TEAM_NAME, wordsLeft } from "../lib/game";

/** Guesses of the clue that just arrived (word -> reveal order), for the reveal animation. */
export function useFreshGuesses(board) {
  const [fresh, setFresh] = useState(null);
  const prev = useRef(null);
  const key = clueKey(board);
  useEffect(() => {
    const before = prev.current;
    prev.current = key;
    // Only animate a clue that arrives while we watch (not the state on page load).
    if (!board || before === null || before === key || !before.startsWith(`${board.id}:`)) return setFresh(null);
    const last = board.clues[board.clues.length - 1];
    setFresh(last ? new Map(last.guesses.map((w, i) => [w, i])) : null);
  }, [key]);
  return fresh;
}

export function Scores({ state }) {
  const b = state.board;
  return (
    <div className="scores" aria-label="Score">
      {["red", "blue"].map((t) => (
        <div key={t} className={`score s-${t} ${b && !b.ended && b.turn === t ? "active" : ""}`}>
          <TypeIcon type={t} />
          <span className="score-team">{TEAM_NAME[t]}</span>
          <span className="score-wins" title="Games won">{state.scores[t]}</span>
          <span className="score-left">{b ? `${wordsLeft(b, t)} left` : ""}</span>
        </div>
      ))}
    </div>
  );
}

function LastClue({ board, fresh }) {
  const last = board?.clues[board.clues.length - 1];
  if (!last) return <div className="last-clue empty">No clues yet. The computer is waiting.</div>;
  const type = (w) => board.cards.find((c) => c.w === w)?.type;
  return (
    <div className={`last-clue c-${last.team}`}>
      <div className="last-label">{TEAM_NAME[last.team]}'s clue</div>
      <div className="last-word">
        <span>{last.word}</span>
        <span className="last-num">{last.num}</span>
      </div>
      <div className="guesses">
        <span className="guesses-label">Computer guessed</span>
        {last.guesses.map((w, i) => (
          <span key={w} className={`guess g-${type(w)} ${fresh ? "fresh" : ""}`} style={fresh ? { "--d": `${i * 650}ms` } : undefined}>
            <TypeIcon type={type(w)} />
            {w}
          </span>
        ))}
      </div>
    </div>
  );
}

function TurnPanel({ state, send, lastError }) {
  const b = state.board;
  if (!b) return null;
  if (b.ended) {
    return (
      <div className={`turn-panel ended c-${b.winner}`}>
        <div className="turn-big">{TEAM_NAME[b.winner]} wins!</div>
        <div className="turn-sub">{endReason(b)}</div>
        {state.you.host && (
          <button className="btn" type="button" onClick={() => send({ t: "new-board" })}>
            New game
          </button>
        )}
      </div>
    );
  }
  const rep = state.reps?.[b.turn];
  const repOnline = !!rep?.connected;
  return (
    <div className={`turn-panel c-${b.turn}`}>
      <div className="turn-big">
        <TypeIcon type={b.turn} /> {TEAM_NAME[b.turn]}'s turn
      </div>
      <div className="turn-sub">
        {repOnline
          ? `Waiting for ${rep.name || `the ${TEAM_NAME[b.turn]} representative`} to send a clue…`
          : rep
            ? `${TEAM_NAME[b.turn]}'s representative is offline.`
            : `${TEAM_NAME[b.turn]} has no representative yet.`}
      </div>
      {state.you.host && !repOnline && <ClueForm board={b} send={send} lastError={lastError} label={`Association (for ${TEAM_NAME[b.turn]})`} />}
    </div>
  );
}

/**
 * The shared big screen (host), a host's phone, or a read-only mirror. On wide screens
 * it fits the viewport (board left, game panel right); on phones it stacks.
 */
export default function Display({ code, room, onPhoneView }) {
  const { state, send, lastError } = room;
  const host = !!state?.you.host;
  const board = state?.board;
  const fresh = useFreshGuesses(board);
  const [rules, setRules] = useState(false);
  const [card, setCard] = useState(null);
  const bothReps = !!(state?.reps?.red && state?.reps?.blue);
  const started = !!board?.clues.length;
  const [joinOpen, setJoinOpen] = useState(null); // null = automatic
  const showJoin = host && (joinOpen ?? !(bothReps || started));

  return (
    <div className={`display ${host ? "is-host" : "is-mirror"}`}>
      <header className="topbar">
        <AllGames live />
        <div className="brand">
          Codenames <span>vs the Computer</span>
        </div>
        <button
          className="room-badge"
          type="button"
          onClick={() => host && setJoinOpen(!showJoin)}
          disabled={!host}
          title={host ? "Show the join codes" : undefined}
        >
          Room <b>{code}</b>
        </button>
        {state && <Scores state={state} />}
        <div className="topbar-actions">
          {host ? (
            <>
              <button className="btn ghost small" type="button" onClick={() => setJoinOpen(!showJoin)}>
                {showJoin ? "Hide codes" : "Join codes"}
              </button>
              <button className="btn ghost small" type="button" onClick={() => setRules(true)}>
                Tutorial
              </button>
              {onPhoneView && (
                <button className="btn ghost small" type="button" onClick={onPhoneView}>
                  Phone view
                </button>
              )}
              <button className="btn small" type="button" onClick={() => send({ t: "new-board" })}>
                New game
              </button>
              <details className="menu">
                <summary className="btn ghost small" aria-label="More host controls">
                  ⋯
                </summary>
                <div className="menu-items">
                  <button type="button" onClick={() => confirm("Reset the scores to 0 and deal a new board?") && send({ t: "reset" })}>
                    Reset scores
                  </button>
                  <a href="/codenames/">Leave (the room stays open; it closes 15 min after everyone leaves)</a>
                  <button type="button" className="danger" onClick={() => confirm(`End room ${code} now? Every screen showing it will close.`) && room.endRoom()}>
                    End room
                  </button>
                </div>
              </details>
            </>
          ) : null}
        </div>
      </header>

      {!host && state && (
        <div className="watch-note">
          Watching (read-only) — the host's screen and the team representatives control the game.
          {!state.hostOnline && " The host's screen is offline right now."}
          {!room.signedIn && (
            <>
              {" "}
              <HostSignIn code={code} />
            </>
          )}
        </div>
      )}

      <main className="stage">
        <Board board={board} fresh={fresh} onCard={setCard} />
        <aside className="side">
          {state && <TurnPanel state={state} send={send} lastError={lastError} />}
          <LastClue board={board} fresh={fresh} />
          <KeyMap board={board} />
        </aside>
      </main>

      {host && state?.repLinks && <JoinPanel code={code} state={state} send={send} open={showJoin} onClose={() => setJoinOpen(false)} />}

      <Modal open={rules} onClose={() => setRules(false)} title="How to play" back>
        <Rules />
      </Modal>
      <Modal open={!!card} onClose={() => setCard(null)} title={card?.w} back>
        {card?.d?.length ? (
          <ol className="defs">
            {card.d.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ol>
        ) : (
          <p className="muted">No definition available.</p>
        )}
      </Modal>
    </div>
  );
}
