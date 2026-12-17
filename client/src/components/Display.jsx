import React, { useEffect, useRef, useState } from "react";
import Board from "./Board";
import ClueForm from "./ClueForm";
import JoinPanel from "./JoinPanel";
import Modal, { Rules } from "./Modal";
import { Chip, MachineEye, TypeBadge, TypeIcon } from "./Icons";
import { AllGames, HostSignIn } from "./Nav";
import { endReason, GAME_NAME, other, TYPE_LABEL, pendingClue, rejectedClue, TEAM_NAME, wordsLeft } from "../lib/game";
import { useRevealSequence } from "../lib/reveal";
import { useChange, useCountUp } from "../lib/motion";
import { FitText } from "../lib/fit";

/** Poker chips sliding off (a word was found) or stacking on (a game won) a score plate. */
function useChipFly(value) {
  const [fly, setFly] = useState(null);
  useChange(value, (v, prev) => setFly({ key: `${v}:${Date.now()}`, dir: v < prev ? "off" : "on" }));
  useEffect(() => {
    if (!fly) return;
    const t = setTimeout(() => setFly(null), 900);
    return () => clearTimeout(t);
  }, [fly]);
  return fly;
}

/** One team's score plate: a chip with the words left (counts down), games won, "your move". */
function TeamPlate({ team, wins, left, active }) {
  const w = useCountUp(wins);
  const l = useCountUp(left ?? 0);
  const flyLeft = useChipFly(left ?? 0);
  const flyWins = useChipFly(wins);
  return (
    <div className={`plate pl-${team} ${active ? "active" : ""}`} aria-label={`${TEAM_NAME[team]}: ${left ?? 0} words left, ${wins} won`}>
      <span className="plate-chip">
        <Chip tone={team} className={l.pop ? "pop" : ""}>{left !== null ? l.shown : <TypeIcon type={team} />}</Chip>
        {flyLeft && <i key={flyLeft.key} className={`chip-fly pc-${team} ${flyLeft.dir}`} aria-hidden="true" />}
      </span>
      <span className="plate-name">
        {TEAM_NAME[team]}
        {left !== null && <small>left</small>}
      </span>
      <span className="plate-wins" title="Games won">
        <b className={w.pop ? "pop" : ""}>{w.shown}</b> won
        {flyWins && <i key={flyWins.key} className={`chip-fly pc-gold ${flyWins.dir}`} aria-hidden="true" />}
      </span>
      {active && <span className="plate-move">Your move</span>}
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
        <div className="turn-kicker">Heist over</div>
        <div className="turn-title">
          <TypeBadge type={b.winner} /> {TEAM_NAME[b.winner]} wins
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
          <TypeBadge type={p.team} /> {TEAM_NAME[p.team]} proposes
        </div>
        <div className="envelope">
          <FitText className="env-word">{p.word}</FitText>
          <span className="env-bet">
            bet on
            <br />
            {p.num} word{p.num === 1 ? "" : "s"}
          </span>
          <Chip tone="gold" className="env-chip">
            {p.num}
          </Chip>
        </div>
        <div className="turn-wait">
          <TypeBadge type={judge} />
          <span>
            Waiting for {TEAM_NAME[judge]} to approve
            {!judgeRep?.connected && <small> {TEAM_NAME[judge]} has no representative online: the host decides.</small>}
          </span>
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
        <TypeBadge type={b.turn} /> {TEAM_NAME[b.turn]}'s turn
      </div>
      {rej && (
        <div className="turn-rejected">
          {rej.by === "host" ? "The host" : TEAM_NAME[rej.by]} rejected “{rej.word}”. Send a different word.
        </div>
      )}
      <div className="turn-sub">
        {b.revealing
          ? "The Machine is cracking the table…"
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

/** The Machine's line and its eye's mood, from what is happening right now. */
function machineMood(state, b, seq) {
  const clues = b?.clues ?? [];
  const last = clues[clues.length - 1];
  const pending = pendingClue(state);
  const type = (w) => b.cards.find((c) => c.w === w)?.type;
  if (seq.thinking) return { mood: "narrow", says: `“${(last?.word ?? "").toUpperCase()}” for ${last?.num ?? ""}. Casing the table…` };
  if (b?.revealing) {
    if (seq.scanning >= 0) return { mood: "wide", says: seq.scanning === 0 ? "This one. I'm sure of it." : "And next… this one." };
    const w = last?.guesses[seq.flipped - 1];
    const t = w && type(w);
    if (t === "bomb") return { mood: "alarm", says: "The assassin! Abort, abort!" };
    if (t === last?.team) return { mood: "wink", says: `Cracked “${w}”. Too easy.` };
    return { mood: "alarm", says: `Alarm! “${w}” wasn't yours.` };
  }
  if (b?.ended) return { mood: "sly", says: "Heist over. Same table tomorrow, darlings?" };
  if (pending) return { mood: "sly", says: `“${pending.word.toUpperCase()}” for ${pending.num === 1 ? "one" : pending.num}? Darling, I already have a hunch.` };
  if (last) return { mood: "sly", says: `Done. ${TEAM_NAME[b.turn]}, deal me your clue.` };
  return { mood: "sly", says: "Deal me a clue, darlings. I hardly ever miss." };
}

/** The Machine: its eye, what it says, the last heist (clue + picks) and earlier clues. */
function MachinePanel({ state, view, seq }) {
  const b = view;
  const clues = b?.clues ?? [];
  const last = clues[clues.length - 1];
  const type = (w) => b.cards.find((c) => c.w === w)?.type;
  const { mood, says } = machineMood(state, b, seq);
  const slots = b?.revealing ? seq.n - seq.flipped : 0;
  const busy = !!b?.revealing;

  return (
    <section className={`machine ${busy ? "busy" : ""} m-${mood}`} aria-live="polite">
      <header className="machine-head">
        <MachineEye mood={mood} key={mood === "alarm" ? `a${seq.flipped}` : "eye"} />
        <div className="machine-text">
          <div className="machine-name">The Machine</div>
          <div className="machine-says">{says}</div>
        </div>
      </header>
      {last ? (
        <>
          <div className={`heist-label rc-${last.team}`}>
            Last heist: {TEAM_NAME[last.team]}'s clue <b>“{last.word}”</b> <Chip tone={last.team}>{last.num}</Chip>
          </div>
          <ol className={`picks ${last.guesses.length + slots > 4 ? "many" : ""}`} aria-label="The Machine picked">
            {last.guesses.map((w, i) => {
              const t = type(w);
              return (
                <li key={w} className={`pick pk-${t}`}>
                  <span className="pick-i">{i + 1}</span>
                  <TypeBadge type={t} />
                  <span className="pick-w">{w}</span>
                  <span className={`pick-r ${t === last.team ? "ok" : t === "bomb" ? "boom" : "bad"}`}>
                    {t === last.team ? "Cracked" : t === "bomb" ? "Busted" : "Alarm"}
                  </span>
                </li>
              );
            })}
            {Array.from({ length: slots }, (_, i) => (
              <li key={`s${i}`} className={`pick slot ${i === 0 && seq.scanning >= 0 ? "reading" : ""}`} aria-hidden="true">
                <span className="pick-i">{last.guesses.length + i + 1}</span>
                <span className="slot-bar" />
              </li>
            ))}
          </ol>
        </>
      ) : (
        <div className="heist-label empty">No heist yet. The first clue opens the table.</div>
      )}
      {clues.length > 1 && (
        <ol className="history" aria-label="Earlier clues">
          {clues
            .slice(0, -1)
            .reverse()
            .map((c) => (
              <li key={c.at + c.word}>
                <TypeBadge type={c.team} />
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

const CONFETTI = Array.from({ length: 40 }, (_, i) => i);

/** Game over: the jackpot. A gold marquee plate, chips and confetti in the winner's colour. */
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
      <div className="go-rays" aria-hidden="true" />
      <div className="confetti" aria-hidden="true">
        {CONFETTI.map((i) => (
          <i
            key={i}
            className={i % 3 === 0 ? "cf-chip" : ""}
            style={{ "--x": `${(i * 37) % 100}%`, "--d": `${(i % 8) * 80}ms`, "--r": `${(i * 53) % 360}deg`, "--s": `${0.7 + ((i * 13) % 6) / 10}` }}
          >
            {i % 3 === 0 ? <Chip tone={i % 2 ? w : "gold"} /> : <TypeIcon type={w} />}
          </i>
        ))}
      </div>
      <div className={`go-plate ${bomb ? "by-bomb" : ""}`} onClick={(e) => e.stopPropagation()}>
        <div className="go-marquee">{bomb ? "Jackpot" : "Heist complete"}</div>
        <div className="go-title">
          <TypeBadge type={w} /> {TEAM_NAME[w]} wins
        </div>
        <div className="go-reason">{endReason(board)}</div>
        <div className="go-score">
          <span className="gs-red">
            <Chip tone="red">{state.scores.red}</Chip> Red
          </span>
          <span className="gs-blue">
            <Chip tone="blue">{state.scores.blue}</Chip> Blue
          </span>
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
  const [hostOpen, setHostOpen] = useState(false); // host buttons start collapsed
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
          <span className="brand-name">Codenames</span>
          <span className="brand-sub">vs The Machine</span>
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
          <div className={`topbar-actions ${hostOpen ? "open" : ""}`}>
            <button className="btn ghost small host-toggle-tv" type="button" aria-expanded={hostOpen} aria-controls="tv-host-actions" onClick={() => setHostOpen(!hostOpen)}>
              Host controls <span className="host-chev" aria-hidden="true">▾</span>
            </button>
            {hostOpen && (
              <div className="host-actions" id="tv-host-actions">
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
                <button className="btn ghost small" type="button" onClick={() => confirm("Reset the scores to 0 and deal a new board?") && send({ t: "reset" })}>
                  Reset scores
                </button>
                <a className="btn ghost small" href="/codenames/" title="The room stays open; it closes 15 min after everyone leaves">
                  Leave
                </a>
                <button className="btn danger small" type="button" onClick={() => confirm(`End room ${code} now? Every screen showing it will close.`) && room.endRoom()}>
                  End room
                </button>
              </div>
            )}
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
          <span className="band-card" aria-hidden="true">
            <TypeIcon type={banner.team} />
          </span>
          <span className="band-text">
            <small>Place your bets</small>
            {TEAM_NAME[banner.team]}'s turn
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
          <span className="lasers" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <i key={i} style={{ "--l": i }} />
            ))}
          </span>
          <span className="assassin-word">
            <small>Alarm</small>
            <span>
              <TypeIcon type="bomb" /> Assassin
            </span>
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
