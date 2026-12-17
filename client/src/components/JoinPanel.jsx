import React, { useEffect } from "react";
import { QrCode } from "../lib/qr";
import { MachineEye, TypeBadge } from "./Icons";
import { AllGames } from "./Nav";
import { GAME_NAME, prettyLink, repLink, TEAM_NAME, watchLink } from "../lib/game";

function RepBadge({ code, team, token, rep, send }) {
  const url = repLink(code, team, token);
  return (
    <section className={`rep-badge rb-${team} ${rep ? "bound" : ""}`}>
      <header>
        <TypeBadge type={team} />
        <div>
          <div className="rep-title">{TEAM_NAME[team]} representative</div>
          <div className="rep-sub">{rep ? `This phone sends ${TEAM_NAME[team]}'s clues.` : `Only ${TEAM_NAME[team]}'s representative scans this.`}</div>
        </div>
      </header>
      {rep ? (
        <div className="rep-bound">
          <div className="rep-name">
            <span className={`dot ${rep.connected ? "on" : "off"}`} aria-hidden="true" />
            {rep.name || `${TEAM_NAME[team]} representative`}
          </div>
          <div className="rep-status">{rep.connected ? "Connected" : "Phone offline. The host can type their clue meanwhile."}</div>
          <button
            className="btn ghost small"
            type="button"
            onClick={() => confirm(`Replace the ${TEAM_NAME[team]} representative? Their phone stops controlling ${TEAM_NAME[team]} and a new code appears.`) && send({ t: "replace-rep", team })}
          >
            Replace {TEAM_NAME[team]} representative
          </button>
        </div>
      ) : (
        <div className="rep-qr">
          <QrCode text={url} label={`${TEAM_NAME[team]} representative code`} />
          <div className="link-text">{prettyLink(url)}</div>
        </div>
      )}
    </section>
  );
}

/**
 * The lobby: full screen on the display before the game starts (and whenever the host
 * opens the join codes). Two representative codes, one watch code, the room code.
 */
export default function JoinPanel({ code, state, send, open, onClose }) {
  const watch = watchLink(code);
  useEffect(() => {
    if (!open) return;
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  const joined = ["red", "blue"].filter((t) => state.reps[t]).length;
  return (
    <div className="lobby" role="dialog" aria-label="Join codes">
      <header className="lobby-top">
        <AllGames live />
        <button className="btn ghost" type="button" onClick={onClose}>
          {joined === 2 ? "Show the board" : "Hide the codes"}
        </button>
      </header>
      <div className="lobby-head">
        <MachineEye mood="sly" className="lobby-eye" />
        <div className="lobby-intro">
          <h1 className="lobby-title">
            <span className="title-name">Codenames</span>
            <span className="title-sub">vs The Machine</span>
          </h1>
          <p className="lobby-lead">
            Each team picks one representative to scan their team's code. Their phone sends the team's clues and approves the
            other team's. Everyone else watches this screen.
          </p>
        </div>
        <div className="lobby-code" aria-label={`Room code ${code}`}>
          <span className="lobby-code-label">Room</span>
          <span className="lobby-code-value">{code}</span>
        </div>
      </div>
      <div className="lobby-grid">
        {["red", "blue"].map((t) => (
          <RepBadge key={t} code={code} team={t} token={state.repLinks[t]} rep={state.reps[t]} send={send} />
        ))}
        <section className="watch-card">
          <QrCode text={watch} label="Watch on your phone" className="small" />
          <div>
            <div className="watch-title">Watch on your phone</div>
            <div className="watch-sub">A read-only copy of this screen. Not for representatives.</div>
            <div className="link-text">{prettyLink(watch)}</div>
          </div>
        </section>
      </div>
      <p className="lobby-foot">
        {joined === 2
          ? "Both representatives are in. The board opens now."
          : `${joined} of 2 representatives in. The game starts with the first clue.`}{" "}
        <span className="sr-only">{GAME_NAME}</span>
      </p>
    </div>
  );
}
