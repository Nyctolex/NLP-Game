import React, { useEffect, useRef, useState } from "react";
import Board from "./Board";
import ClueForm from "./ClueForm";
import JoinPanel from "./JoinPanel";
import Modal, { Rules } from "./Modal";
import { Lamp, TypeBadge, TypeIcon } from "./Icons";
import { AllGames, HostSignIn } from "./Nav";
import { endReason, GAME_NAME, other, TYPE_LABEL, pendingClue, rejectedClue, TEAM_NAME, wordsLeft } from "../lib/game";
import { useRevealSequence } from "../lib/reveal";
import { useChange, useCountUp } from "../lib/motion";

/** One team's score plate: badge, name, games won (counts up) and words left. */
function TeamPlate({ team, wins, left, active }) {
  const w = useCountUp(wins);
  const l = useCountUp(left ?? 0);
  return (
    <div className={`plate pl-${team} ${active ? "active" : ""}`} aria-label={`${TEAM_NAME[team]}: ${wins} won, ${left ?? 0} words left`}>
      <TypeBadge type={team} />
      <span className="plate-name">{TEAM_NAME[team]}</span>
      {left !== null && (
        <span className="plate-left">
          <b className={l.pop ? "pop" : ""}>{l.shown}</b> left
        </span>
      )}
      <span className="plate-wins" title="Games won">
        <b className={w.pop ? "pop" : ""}>{w.shown}</b> won
      </span>
    </div>
  );
}

export function Scores({ state, board }) {
  return (
    <div className="plates" aria-label="Score">
      {["red", "blue"].map((t) => (
        <TeamPlate key={t} team={t} wins={state.scores[t]} left={board ? wordsLeft(board, t) : null} active={board && !board.ended && board.turn === t} />
      ))}
    </div>
  );
}

/** Host buttons to approve or reject the pending clue (override for an absent rep). */
export function JudgeButtons({ state, send, compact = false }) {
  const p = pendingClue(state);
  if (!p) return null;
  const judge = other(p.team);
  return (
    <div className={`judge ${compact ? "compact" : ""}`}>
      <button className="btn" type="button" onClick={() => send({ t: "approve", turn: p.turn })}>
        Approve for {TEAM_NAME[judge]}
      </button>
      <button className="btn ghost" type="button" onClick={() => send({ t: "reject", turn: p.turn })}>
        Reject
      </button>
    </div>
  );
}

function TurnPanel({ state, view, send, lastError }) {
  const b = view;
  if (!b) return null;
  if (b.ended) {
    return (
      <section className={`turn ended tc-${b.winner}`}>
        <div className="turn-title">
          <TypeIcon type={b.winner} /> {TEAM_NAME[b.winner]} wins
        </div>
        <div className="turn-sub">{endReason(b)}</div>
        {state.you.host && (
          <button className="btn on-team" type="button" onClick={() => send({ t: "new-board" })}>
            New game
          </button>
        )}
      </section>
    );
  }
  const p = !b.revealing && pendingClue(state);
  if (p) {
    const judge = other(p.team);
    const judgeRep = state.reps?.[judge];
    return (
      <section className={`turn pending tc-${p.team}`} aria-live="polite">
        <div className="turn-kicker">
          <TypeIcon type={p.team} /> {TEAM_NAME[p.team]} proposes
        </div>
        <div className="turn-clue">
          <span>{p.word}</span>
          <span className="num">{p.num}</span>
        </div>
        <div className="turn-sub">
          Waiting for {TEAM_NAME[judge]} to approve.
          {!judgeRep?.connected && ` ${TEAM_NAME[judge]} has no representative online: the host decides.`}
        </div>
        {state.you.host && <JudgeButtons state={state} send={send} />}
      </section>
    );
  }
  const rep = state.reps?.[b.turn];
  const repOnline = !!rep?.connected;
  const rej = !b.revealing && rejectedClue(state);
  return (
    <section className={`turn tc-${b.turn}`} aria-live="polite">
      <div className="turn-title">
        <TypeIcon type={b.turn} /> {TEAM_NAME[b.turn]}'s turn
      </div>
      {rej && (
        <div className="turn-rejected">
          {rej.by === "host" ? "The host" : TEAM_NAME[rej.by]} rejected “{rej.word}”. Send a different word.
        </div>
      )}
      <div className="turn-sub">
        {b.revealing
          ? "The Machine is guessing…"
          : repOnline
            ? `Waiting for ${rep.name || `${TEAM_NAME[b.turn]}'s representative`} to send a clue.`
            : rep
              ? `${TEAM_NAME[b.turn]}'s representative is offline.`
              : `${TEAM_NAME[b.turn]} has no representative yet.`}
      </div>
      {state.you.host && !repOnline && !b.revealing && (
        <ClueForm board={state.board} send={send} lastError={lastError} resetKey={state.rejected?.at} label={`Association (for ${TEAM_NAME[b.turn]})`} />
      )}
    </section>
  );
}

/** The Machine: indicator lamp, what it is doing, the clue readout and its picks. */
function MachinePanel({ state, view, seq }) {
  const b = view;
  const clues = b?.clues ?? [];
  const last = clues[clues.length - 1];
  const type = (w) => b.cards.find((c) => c.w === w)?.type;
  const pending = pendingClue(state);
  let says = "Waiting for the first clue.";
  let lamp = "idle";
  if (seq.thinking) [says, lamp] = ["Reading the board…", "busy"];
  else if (b?.revealing) [says, lamp] = [`Picked ${seq.flipped} of ${seq.n}`, "busy"];
  else if (b?.ended) says = "Board over.";
  else if (pending) [says, lamp] = ["A clue is waiting for approval.", "wait"];
  else if (last) says = `Done. Over to ${TEAM_NAME[b.turn]}.`;
  const slots = b?.revealing ? seq.n - seq.flipped : 0;

  return (
    <section className={`machine ${lamp === "busy" ? "busy" : ""}`} aria-live="polite">
      <header className="machine-head">
        <Lamp state={lamp} />
        <div>
          <div className="machine-name">The Machine</div>
          <div className="machine-says">{says}</div>
        </div>
      </header>
      {last ? (
        <>
          <div className={`readout rc-${last.team}`}>
            <span className="readout-team">
              <TypeIcon type={last.team} /> {TEAM_NAME[last.team]}'s clue
            </span>
            <span className="readout-word">
              {last.word}
              <span className="readout-num">{last.num}</span>
            </span>
          </div>
          <ol className="picks" aria-label="The Machine picked">
            {last.guesses.map((w) => (
              <li key={w} className={`pick pk-${type(w)}`}>
                <TypeBadge type={type(w)} />
                <span>{w}</span>
              </li>
            ))}
            {Array.from({ length: slots }, (_, i) => (
              <li key={`s${i}`} className={`pick slot ${i === 0 && seq.scanning >= 0 ? "reading" : ""}`} aria-hidden="true">
                <span />
              </li>
            ))}
          </ol>
        </>
      ) : (
        <div className="readout empty">No clue yet</div>
      )}
      {clues.length > 1 && (
        <ol className="history" aria-label="Earlier clues">
          {clues
            .slice(0, -1)
            .reverse()
            .map((c) => (
              <li key={c.at + c.word}>
                <TypeIcon type={c.team} className={`ink-${c.team}`} />
                <b>{c.word}</b> {c.num}
                <span className="history-picks">
                  {c.guesses.map((w) => (
                    <TypeBadge key={w} type={type(w)} />
                  ))}
                </span>
              </li>
            ))}
        </ol>
      )}
    </section>
  );
}

/** What the corner badges mean (everyone in the room sees the key; only the Machine doesn't). */
export function Legend() {
  return (
    <ul className="legend" aria-label="Card badges">
      {["red", "blue", "neutral", "bomb"].map((t) => (
        <li key={t}>
          <TypeBadge type={t} /> {TYPE_LABEL[t]}
        </li>
      ))}
    </ul>
  );
}

const CONFETTI = Array.from({ length: 34 }, (_, i) => i);

/** Game over: the winner's plate stamps in, confetti in their colour and shape. */
function GameOver({ state, board, onClose, send }) {
  const w = board.winner;
  const bomb = board.cards.some((c) => c.type === "bomb" && c.revealed);
  useEffect(() => {
    const t = setTimeout(onClose, 9000);
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", k);
    };
  }, [onClose]);
  return (
    <div className={`gameover go-${w}`} onClick={onClose} role="dialog" aria-label={`${TEAM_NAME[w]} wins`}>
      <div className="confetti" aria-hidden="true">
        {CONFETTI.map((i) => (
          <i key={i} style={{ "--x": `${(i * 37) % 100}%`, "--d": `${(i % 7) * 70}ms`, "--r": `${(i * 53) % 360}deg`, "--s": `${0.7 + ((i * 13) % 6) / 10}` }}>
            <TypeIcon type={w} />
          </i>
        ))}
      </div>
      <div className={`go-plate ${bomb ? "by-bomb" : ""}`} onClick={(e) => e.stopPropagation()}>
        <TypeIcon type={w} className="go-icon" />
        <div className="go-title">{TEAM_NAME[w]} wins</div>
        <div className="go-reason">{endReason(board)}</div>
        <div className="go-score">
          <span className="ink-red">Red {state.scores.red}</span>
          <span className="ink-blue">Blue {state.scores.blue}</span>
        </div>
        <div className="go-actions">
          {state.you.host && (
            <button className="btn big" type="button" onClick={() => send({ t: "new-board" })}>
              New game
            </button>
          )}
          <button className="btn ghost big" type="button" onClick={onClose}>
            Look at the board
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * The shared big screen (host), a host's phone, or a read-only mirror. On wide screens
 * it fits the viewport (tray left, turn + Machine right); on phones it stacks.
 */
export default function Display({ code, room, onPhoneView }) {
  const { state, send, lastError } = room;
  const host = !!state?.you.host;
  const board = state?.board;
  const { seq, view } = useRevealSequence(board);
  const [rules, setRules] = useState(false);
  const [card, setCard] = useState(null);
  const bothReps = !!(state?.reps?.red && state?.reps?.blue);
  const started = !!board?.clues.length;
  const [joinOpen, setJoinOpen] = useState(null); // null = automatic
  const showJoin = host && (joinOpen ?? !(bothReps || started));

  // Big moments: turn band, rejection band, assassin hit, game over.
  const [banner, setBanner] = useState(null);
  const [hit, setHit] = useState(false);
  const [over, setOver] = useState(false);
  const turnKey = view && !view.ended && !view.revealing ? `${view.id}:${view.turn}` : null;
  // (not for the state on page load, and not behind the lobby; the key is null mid-reveal)
  const lastTurn = useRef(null);
  useEffect(() => {
    if (!turnKey) return;
    const before = lastTurn.current;
    lastTurn.current = turnKey;
    if (before && before !== turnKey && !showJoin) setBanner({ kind: "turn", team: view.turn, key: turnKey });
  }, [turnKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useChange(showJoin, (open) => !open && turnKey && setBanner({ kind: "turn", team: view.turn, key: `${turnKey}:lobby` }));
  useChange(state?.rejected?.at ?? null, (at) => at && setBanner({ kind: "reject", team: state.rejected.by, word: state.rejected.word, key: at }));
  useChange(seq.flipped, (n) => {
    const last = board?.clues[board.clues.length - 1];
    const w = last?.guesses[n - 1];
    if (seq.fresh && w && board.cards.find((c) => c.w === w)?.type === "bomb") setHit(true);
  });
  useChange(!!view?.ended, (ended) => setOver(ended));
  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), banner.kind === "turn" ? 1500 : 1800);
    return () => clearTimeout(t);
  }, [banner]);
  useEffect(() => {
    if (!hit) return;
    const t = setTimeout(() => setHit(false), 1900);
    return () => clearTimeout(t);
  }, [hit]);

  return (
    <div className={`display ${host ? "is-host" : "is-mirror"} ${hit ? "is-hit" : ""}`}>
      <header className="topbar">
        <AllGames live />
        <div className="brand">
          Codenames <span>vs The Machine</span>
        </div>
        {state && <Scores state={state} board={view} />}
        <button
          className="room-badge"
          type="button"
          onClick={() => host && setJoinOpen(!showJoin)}
          disabled={!host}
          title={host ? "Show the join codes" : undefined}
        >
          Room <b>{code}</b>
        </button>
        {host && (
          <div className="topbar-actions">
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
          </div>
        )}
      </header>

      {!host && state && (
        <div className="watch-note">
          Watching (read-only). The host's screen and the team representatives control the game.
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
        <section className="tray" aria-label={GAME_NAME}>
          <Board board={view} seq={seq} onCard={setCard} thinking={seq.thinking} keyed />
        </section>
        <Legend />
        {state && <TurnPanel state={state} view={view} send={send} lastError={lastError} />}
        {state && view && <MachinePanel state={state} view={view} seq={seq} />}
      </main>

      {banner?.kind === "turn" && (
        <div className={`band band-turn bt-${banner.team}`} key={banner.key} role="status">
          <span>
            <TypeIcon type={banner.team} /> {TEAM_NAME[banner.team]}'s turn
          </span>
        </div>
      )}
      {banner?.kind === "reject" && (
        <div className="band band-reject" key={banner.key} role="status">
          <span>
            Rejected by {banner.team === "host" ? "the host" : TEAM_NAME[banner.team]}: “{banner.word}”
          </span>
        </div>
      )}
      {hit && (
        <div className="assassin-hit" role="status">
          <span className="assassin-word">
            <TypeIcon type="bomb" /> Assassin
          </span>
        </div>
      )}
      {over && !hit && view?.ended && <GameOver state={state} board={view} send={send} onClose={() => setOver(false)} />}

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
