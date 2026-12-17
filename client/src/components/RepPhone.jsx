import React, { useState } from "react";
import Board from "./Board";
import ClueForm from "./ClueForm";
import JoinPanel from "./JoinPanel";
import HostControls from "./HostControls";
import Modal, { Rules } from "./Modal";
import { AllGames } from "./Nav";
import { Chip, TypeBadge } from "./Icons";
import { FitText } from "../lib/fit";
import { endReason, other, pendingClue, rejectedClue, TEAM_NAME, wordsLeft } from "../lib/game";
import { useRevealSequence } from "../lib/reveal";
import { buzz, useChange, useCountUp } from "../lib/motion";

function PhoneScores({ state }) {
  const r = useCountUp(state.scores.red);
  const b = useCountUp(state.scores.blue);
  return (
    <div className="phone-score" aria-label={`Games won: Red ${state.scores.red}, Blue ${state.scores.blue}`}>
      <Chip tone="red" className={r.pop ? "pop" : ""}>
        {r.shown}
      </Chip>
      <Chip tone="blue" className={b.pop ? "pop" : ""}>
        {b.shown}
      </Chip>
    </div>
  );
}

/** A proposed clue on an ivory envelope with its number as a gold chip. */
function Envelope({ word, num }) {
  return (
    <div className="envelope small">
      <FitText className="env-word">{word}</FitText>
      <Chip tone="gold" className="env-chip">
        {num}
      </Chip>
    </div>
  );
}

function PhoneLast({ board }) {
  const last = board?.clues[board.clues.length - 1];
  if (!last) return null;
  const type = (w) => board.cards.find((c) => c.w === w)?.type;
  return (
    <section className="phone-last" aria-label="Last clue">
      <span className="phone-last-clue">
        Last heist: <TypeBadge type={last.team} /> {last.word} <Chip tone={last.team}>{last.num}</Chip>
      </span>
      {last.guesses.map((w) => (
        <span key={w} className="mini-pick">
          <TypeBadge type={type(w)} />
          {w}
        </span>
      ))}
    </section>
  );
}

/** Host extras on a phone: controls, join codes and the tutorial. */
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

/** Approve / Reject the other team's pending clue (big, docked at the bottom). */
function ApproveDock({ pending, send }) {
  const [sent, setSent] = useState(null);
  const busy = sent === pending.at;
  const act = (t) => {
    if (send({ t, turn: pending.turn })) {
      setSent(pending.at);
      buzz(15);
    }
  };
  return (
    <div className="judge-dock">
      <button className="btn submit approve" type="button" disabled={busy} onClick={() => act("approve")}>
        Approve “{pending.word}”
      </button>
      <button className="btn ghost submit reject" type="button" disabled={busy} onClick={() => act("reject")}>
        Reject: too close to a board word
      </button>
    </div>
  );
}

/** Phone of a team representative: the keyed board and one-handed clue entry, in the team's colours. */
export default function RepPhone({ code, room, onBigScreen }) {
  const { state, send, lastError } = room;
  const team = state.you.rep;
  const { view: b } = useRevealSequence(state.board);
  const live = b && !b.ended && !b.revealing;
  const p = live ? pendingClue(state) : null;
  const rej = live ? rejectedClue(state) : null;
  const myTurn = live && b.turn === team;
  const mine = p && p.team === team;
  const judging = p && p.team !== team;

  useChange(myTurn && !p, (on) => on && buzz([20, 40, 20]));
  useChange(judging ? p.at : null, (at) => at && buzz([30, 50, 30]));

  let status;
  if (!b) status = <div className="status-big">Dealing…</div>;
  else if (b.ended)
    status = (
      <>
        <div className="status-big">{b.winner === team ? "You won!" : `${TEAM_NAME[b.winner]} wins`}</div>
        <div className="status-sub">
          {endReason(b)} {state.you.host ? "Start the next one below." : "The host starts the next game."}
        </div>
      </>
    );
  else if (b.revealing) status = <div className="status-big">The Machine is cracking the table…</div>;
  else if (mine)
    status = (
      <>
        <div className="status-kicker">
          <TypeBadge type={team} /> You proposed
        </div>
        <Envelope word={p.word} num={p.num} />
        <div className="status-sub">Waiting for {TEAM_NAME[other(team)]} to approve.</div>
      </>
    );
  else if (judging)
    status = (
      <>
        <div className="status-kicker">
          <TypeBadge type={p.team} /> {TEAM_NAME[p.team]} proposes
        </div>
        <Envelope word={p.word} num={p.num} />
        <div className="status-sub">Approve it unless it's too close to a word on the board: the same root, or part of a word.</div>
      </>
    );
  else if (myTurn)
    status = rej ? (
      <>
        <div className="status-big">Rejected by {rej.by === "host" ? "the host" : TEAM_NAME[rej.by]}</div>
        <div className="status-sub">“{rej.word}” was too close. Send a different word. You keep your turn.</div>
      </>
    ) : (
      <>
        <div className="status-big">Your turn</div>
        <div className="status-sub">{wordsLeft(b, team)} of your words left. Give the Machine a clue.</div>
      </>
    );
  else
    status = (
      <>
        <div className="status-big">Waiting for {TEAM_NAME[other(team)]}…</div>
        <div className="status-sub">{wordsLeft(b, team)} of your words left.</div>
      </>
    );

  return (
    <div className={`phone p-${team} ${myTurn || judging ? "has-dock" : ""}`}>
      <div className="phone-nav">
        <AllGames live />
        {state.you.host && <span className="chip">Host</span>}
        <span className="phone-code">
          Room <b>{code}</b>
        </span>
      </div>
      <header className="phone-plate">
        <TypeBadge type={team} />
        <div className="phone-who">
          <div className="phone-role">{TEAM_NAME[team]} representative</div>
          <div className="phone-room">You judge {TEAM_NAME[other(team)]}'s clues</div>
        </div>
        <PhoneScores state={state} />
      </header>

      <section
        className={`phone-status ${myTurn ? `go sc-${team}` : ""} ${rej && myTurn ? "rejected" : ""} ${p ? `judging sc-${p.team}` : ""}`}
        aria-live="polite"
      >
        {status}
      </section>

      <section className="phone-board" aria-label="The key">
        <h2 className="phone-h">The board. Badges show whose word is whose.</h2>
        <Board board={b} keyed compact />
      </section>
      <PhoneLast board={b} />
      {state.you.host && <HostExtras code={code} room={room} onBigScreen={onBigScreen} />}

      {myTurn && !p && (
        <div className="dock">
          <ClueForm board={state.board} send={send} lastError={lastError} resetKey={state.rejected?.at} big />
        </div>
      )}
      {judging && (
        <div className="dock">
          <ApproveDock pending={p} send={send} />
        </div>
      )}
    </div>
  );
}

/** The host's phone (not a representative): game status, fallback clue entry, controls. */
export function HostPhone({ code, room, onBigScreen }) {
  const { state, send, lastError } = room;
  const { view: b } = useRevealSequence(state.board);
  const live = b && !b.ended && !b.revealing;
  const p = live ? pendingClue(state) : null;
  const rep = b ? state.reps[b.turn] : null;
  const fallback = live && !p && !rep?.connected;

  return (
    <div className={`phone p-host ${fallback ? "has-dock" : ""}`}>
      <div className="phone-nav">
        <AllGames live />
        <span className="chip">Host</span>
        <span className="phone-code">
          Room <b>{code}</b>
        </span>
      </div>
      <header className="phone-plate">
        <div className="phone-who">
          <div className="phone-role">Codenames vs The Machine</div>
          <div className="phone-room">Host</div>
        </div>
        <PhoneScores state={state} />
      </header>

      <section className={`phone-status ${b && !b.ended ? `sc-${p ? p.team : b.turn}` : ""} ${p ? "judging" : ""}`} aria-live="polite">
        {!b ? (
          <div className="status-big">Dealing…</div>
        ) : b.ended ? (
          <>
            <div className="status-big">{TEAM_NAME[b.winner]} wins!</div>
            <div className="status-sub">{endReason(b)}</div>
          </>
        ) : b.revealing ? (
          <div className="status-big">The Machine is cracking the table…</div>
        ) : p ? (
          <>
            <div className="status-kicker">
              <TypeBadge type={p.team} /> {TEAM_NAME[p.team]} proposes
            </div>
            <Envelope word={p.word} num={p.num} />
            <div className="status-sub">Waiting for {TEAM_NAME[other(p.team)]} to approve. You can decide for them below.</div>
          </>
        ) : (
          <>
            <div className="status-big">
              <TypeBadge type={b.turn} /> {TEAM_NAME[b.turn]}'s turn
            </div>
            <div className="status-sub">
              {rep?.connected
                ? `Waiting for ${rep.name || `the ${TEAM_NAME[b.turn]} representative`} to send a clue.`
                : `${TEAM_NAME[b.turn]} has no representative online: type their clue below.`}
            </div>
          </>
        )}
      </section>

      <HostExtras code={code} room={room} onBigScreen={onBigScreen} />
      <section className="phone-board" aria-label="The key">
        <h2 className="phone-h">The key</h2>
        <Board board={b} keyed compact />
      </section>
      <PhoneLast board={b} />

      {fallback && (
        <div className="dock">
          <ClueForm board={state.board} send={send} lastError={lastError} resetKey={state.rejected?.at} big label={`Association (for ${TEAM_NAME[b.turn]})`} />
        </div>
      )}
    </div>
  );
}
