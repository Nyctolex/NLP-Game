import React from "react";
import { QrCode } from "../lib/qr";
import { TypeIcon } from "./Icons";
import { prettyLink, repLink, TEAM_NAME, watchLink } from "../lib/game";

function RepCard({ code, team, token, rep, send }) {
  const url = repLink(code, team, token);
  return (
    <section className={`rep-card r-${team}`}>
      <header>
        <TypeIcon type={team} />
        <div>
          <div className="rep-title">{TEAM_NAME[team]} rep</div>
          <div className="rep-sub">One phone per team. Only {TEAM_NAME[team]}'s representative scans this.</div>
        </div>
      </header>
      {rep ? (
        <div className="rep-bound">
          <div className="rep-name">
            <span className={`dot ${rep.connected ? "on" : "off"}`} aria-hidden="true" />
            {rep.name || `${TEAM_NAME[team]} representative`}
          </div>
          <div className="rep-status">{rep.connected ? "Connected" : "Phone offline (the host can type their clue meanwhile)"}</div>
          <button
            className="btn ghost small"
            type="button"
            onClick={() => confirm(`Replace the ${TEAM_NAME[team]} representative? Their phone stops controlling ${TEAM_NAME[team]} and a new code appears.`) && send({ t: "replace-rep", team })}
          >
            Replace {TEAM_NAME[team]} representative
          </button>
        </div>
      ) : (
        <>
          <QrCode text={url} label={`${TEAM_NAME[team]} representative code`} />
          <div className="link-text">{prettyLink(url)}</div>
        </>
      )}
    </section>
  );
}

/** Side drawer on the display: the two team-representative codes and the watch code. */
export default function JoinPanel({ code, state, send, open, onClose }) {
  const watch = watchLink(code);
  return (
    <aside className={`join-panel ${open ? "open" : ""}`} aria-hidden={!open} aria-label="Join codes">
      <div className="join-head">
        <h2>
          Room <span className="code">{code}</span>
        </h2>
        <button className="btn ghost small" type="button" onClick={onClose}>
          Hide
        </button>
      </div>
      <div className="rep-cards">
        {["red", "blue"].map((t) => (
          <RepCard key={t} code={code} team={t} token={state.repLinks[t]} rep={state.reps[t]} send={send} />
        ))}
      </div>
      <section className="watch-card">
        <QrCode text={watch} label="Watch on your phone" className="small" />
        <div>
          <div className="watch-title">Scan to watch on your phone</div>
          <div className="watch-sub">Read-only copy of this board. Not for representatives.</div>
          <div className="link-text">{prettyLink(watch)}</div>
        </div>
      </section>
    </aside>
  );
}
