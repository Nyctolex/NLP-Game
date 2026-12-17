import React, { useState } from "react";

const label = (t) => (t === "red" ? "Red" : t === "blue" ? "Blue" : "Watching");

// Room header: code, scores, players (disconnected ones greyed out), your team,
// and the host's controls (reset, end, kick, reclaim approvals).
export default function RoomBar({ code, state, me, isHost, send }) {
  const [open, setOpen] = useState(false);
  if (!state) return <div className="room-bar">Room {code}</div>;
  const seats = state.seats;

  return (
    <div className="room-bar">
      <div className="room-bar-row">
        <span className="room-code">Room {code}</span>
        <span className="score red-text">Red {state.scores.red}</span>
        <span className="score blue-text">Blue {state.scores.blue}</span>
        {me && (
          <select className="input-box" value={me.team} onChange={(e) => send({ t: "team", team: e.target.value })} aria-label="Your team">
            <option value="red">Red team</option>
            <option value="blue">Blue team</option>
            <option value="spectator">Watching</option>
          </select>
        )}
        <button className="link-button" onClick={() => setOpen(!open)}>
          Players ({seats.filter((s) => s.connected).length}/{seats.length}) {open ? "▲" : "▼"}
        </button>
        {me && (
          <button className="link-button" onClick={() => confirm("Leave this room? Your seat will be freed.") && send({ t: "leave" })}>
            Leave
          </button>
        )}
      </div>

      {isHost && state.reclaims.length > 0 && (
        <div className="room-bar-row">
          {state.reclaims.map((r) => (
            <span key={r.id} className="reclaim-req">
              {r.name ? `“${r.name}”` : "Someone"} wants to reclaim <b>{r.seatName}</b>
              <button className="link-button" onClick={() => send({ t: "approve", requestId: r.id })}>Approve</button>
              <button className="link-button" onClick={() => send({ t: "deny", requestId: r.id })}>Deny</button>
            </span>
          ))}
        </div>
      )}

      {open && (
        <div className="players">
          {seats.map((s) => (
            <div key={s.id} className={`player ${s.connected ? "" : "player-off"}`}>
              <span className={`${s.team}-text`}>●</span> {s.name}
              {s.host && " (host)"}
              {s.id === me?.id && " (you)"} — {label(s.team)}
              {!s.connected && " · disconnected"}
              {isHost && !s.host && (
                <button className="link-button" onClick={() => confirm(`Kick ${s.name}?`) && send({ t: "kick", playerId: s.id })}>
                  Kick
                </button>
              )}
            </div>
          ))}
          {isHost && (
            <div className="host-controls">
              <button className="link-button" onClick={() => send({ t: "new-board" })}>New board</button>
              <button className="link-button" onClick={() => confirm("Reset scores and deal a new board?") && send({ t: "reset" })}>Reset</button>
              <button className="link-button danger" onClick={() => confirm("End the room for everyone?") && send({ t: "end" })}>End room</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
