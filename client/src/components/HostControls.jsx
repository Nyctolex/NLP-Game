import React from "react";
import { TypeBadge } from "./Icons";
import { JudgeButtons } from "./Display";
import { TEAM_NAME } from "../lib/game";

/** Host controls for phones: approve/reject a pending clue, game buttons, representatives. */
export default function HostControls({ code, room, onCodes, onRules, onBigScreen }) {
  const { state, send } = room;
  return (
    <section className="host-controls" aria-label="Host controls">
      <h2 className="host-title">Host controls</h2>
      <JudgeButtons state={state} send={send} compact />
      <div className="host-reps">
        {["red", "blue"].map((t) => {
          const r = state.reps[t];
          return (
            <div key={t} className={`host-rep hr-${t}`}>
              <TypeBadge type={t} />
              <span className="host-rep-name">
                {TEAM_NAME[t]}: {r ? `${r.name || "representative"}${r.connected ? "" : " (offline)"}` : "no representative"}
              </span>
              {r && state.you.rep !== t && (
                <button
                  className="btn ghost small"
                  type="button"
                  onClick={() => confirm(`Replace the ${TEAM_NAME[t]} representative? Their phone stops controlling ${TEAM_NAME[t]} and a new code appears.`) && send({ t: "replace-rep", team: t })}
                >
                  Replace
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="host-buttons">
        <button className="btn small" type="button" onClick={() => send({ t: "new-board" })}>
          New game
        </button>
        {onCodes && (
          <button className="btn ghost small" type="button" onClick={onCodes}>
            Join codes
          </button>
        )}
        {onRules && (
          <button className="btn ghost small" type="button" onClick={onRules}>
            Tutorial
          </button>
        )}
        <button className="btn ghost small" type="button" onClick={() => confirm("Reset the scores to 0 and deal a new board?") && send({ t: "reset" })}>
          Reset scores
        </button>
        {onBigScreen && (
          <button className="btn ghost small" type="button" onClick={onBigScreen}>
            Big-screen view
          </button>
        )}
        <button className="btn danger small" type="button" onClick={() => confirm(`End room ${code} now? Every screen showing it will close.`) && room.endRoom()}>
          End room
        </button>
      </div>
    </section>
  );
}
