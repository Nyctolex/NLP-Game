import React, { useState } from "react";
import ClueForm from "./ClueForm";
import KeyMap from "./KeyMap";
import JoinPanel from "./JoinPanel";
import HostControls from "./HostControls";
import Modal, { Rules } from "./Modal";
import { AllGames } from "./Nav";
import { TypeIcon } from "./Icons";
import { endReason, other, TEAM_NAME, wordsLeft } from "../lib/game";

function PhoneScores({ state }) {
  return (
    <div className="rep-score" aria-label="Score">
      <span className="ink-red">
        <TypeIcon type="red" /> {state.scores.red}
      </span>
      <span className="ink-blue">
        <TypeIcon type="blue" /> {state.scores.blue}
      </span>
    </div>
  );
}

function PhoneLast({ board }) {
  const last = board?.clues[board.clues.length - 1];
  if (!last) return null;
  const type = (w) => board.cards.find((c) => c.w === w)?.type;
  return (
    <section className="rep-last">
      <span className={`ink-${last.team}`}>{TEAM_NAME[last.team]}</span> “{last.word}” {last.num} →{" "}
      {last.guesses.map((w) => (
        <span key={w} className={`mini-guess g-${type(w)}`}>
          <TypeIcon type={type(w)} />
          {w}
        </span>
      ))}
    </section>
  );
}

/** Host extras on a phone: controls, join codes drawer and the tutorial. */
function HostExtras({ code, room, onBigScreen }) {
  const [codes, setCodes] = useState(false);
  const [rules, setRules] = useState(false);
  return (
    <>
      <HostControls code={code} room={room} onCodes={() => setCodes(true)} onRules={() => setRules(true)} onBigScreen={onBigScreen} />
      {room.state.repLinks && <JoinPanel code={code} state={room.state} send={room.send} open={codes} onClose={() => setCodes(false)} />}
      <Modal open={rules} onClose={() => setRules(false)} title="How to play" back>
        <Rules />
      </Modal>
    </>
  );
}

/** Phone of a team representative: one-handed clue entry in the team's colours. */
export default function RepPhone({ code, room, onBigScreen }) {
  const { state, send, lastError } = room;
  const team = state.you.rep;
  const b = state.board;
  const myTurn = b && !b.ended && b.turn === team;

  return (
    <div className={`rep-phone p-${team}`}>
      <div className="phone-nav">
        <AllGames live />
        {state.you.host && <span className="chip">Host</span>}
      </div>
      <header className="rep-top">
        <div className="rep-who">
          <TypeIcon type={team} />
          <div>
            <div className="rep-role">{TEAM_NAME[team]} representative</div>
            <div className="rep-room">Room {code}</div>
          </div>
        </div>
        <PhoneScores state={state} />
      </header>

      <section className={`rep-status-card ${myTurn ? "go" : ""}`} aria-live="polite">
        {!b ? (
          "Dealing…"
        ) : b.ended ? (
          <>
            <div className="status-big">{b.winner === team ? "You won!" : `${TEAM_NAME[b.winner]} wins`}</div>
            <div className="status-sub">
              {endReason(b)} {state.you.host ? "Start the next one below." : "The host starts the next game."}
            </div>
          </>
        ) : myTurn ? (
          <>
            <div className="status-big">Your turn</div>
            <div className="status-sub">{wordsLeft(b, team)} of your words left. Give the computer a clue.</div>
          </>
        ) : (
          <>
            <div className="status-big">Waiting for {TEAM_NAME[other(team)]}…</div>
            <div className="status-sub">{wordsLeft(b, team)} of your words left.</div>
          </>
        )}
      </section>

      {myTurn && <ClueForm board={b} send={send} lastError={lastError} big />}
      <PhoneLast board={b} />
      <KeyMap board={b} words title="Key (only for you)" />
      {state.you.host && <HostExtras code={code} room={room} onBigScreen={onBigScreen} />}
    </div>
  );
}

/** The host's phone (not a representative): game status, fallback clue entry, controls. */
export function HostPhone({ code, room, onBigScreen }) {
  const { state, send, lastError } = room;
  const b = state.board;
  const rep = b ? state.reps[b.turn] : null;
  const fallback = b && !b.ended && !rep?.connected;

  return (
    <div className="rep-phone p-host">
      <div className="phone-nav">
        <AllGames live />
        <span className="chip">Host</span>
      </div>
      <header className="rep-top">
        <div className="rep-who">
          <div>
            <div className="rep-role">Codenames</div>
            <div className="rep-room">Room {code}</div>
          </div>
        </div>
        <PhoneScores state={state} />
      </header>

      <section className={`rep-status-card ${b && !b.ended ? `c-${b.turn}` : ""}`} aria-live="polite">
        {!b ? (
          "Dealing…"
        ) : b.ended ? (
          <>
            <div className="status-big">{TEAM_NAME[b.winner]} wins!</div>
            <div className="status-sub">{endReason(b)}</div>
          </>
        ) : (
          <>
            <div className={`status-big ink-${b.turn}`}>
              <TypeIcon type={b.turn} /> {TEAM_NAME[b.turn]}'s turn
            </div>
            <div className="status-sub">
              {rep?.connected
                ? `Waiting for ${rep.name || `the ${TEAM_NAME[b.turn]} representative`} to send a clue…`
                : `${TEAM_NAME[b.turn]} has no representative online: type their clue here.`}
            </div>
          </>
        )}
      </section>

      {fallback && <ClueForm board={b} send={send} lastError={lastError} big label={`Association (for ${TEAM_NAME[b.turn]})`} />}
      <PhoneLast board={b} />
      <HostExtras code={code} room={room} onBigScreen={onBigScreen} />
      <KeyMap board={b} words title="Key" />
    </div>
  );
}
