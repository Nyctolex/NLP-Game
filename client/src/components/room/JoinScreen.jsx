import React, { useState } from "react";

// Shown when this browser has no (valid) seat: pick a nickname + team, or reclaim
// a disconnected seat (e.g. phone lost its storage) with the host's approval.
export default function JoinScreen({ code, needJoin, reclaim, send }) {
  const [name, setName] = useState("");
  const [team, setTeam] = useState("red");

  const submit = (e) => {
    e.preventDefault();
    send({ t: "join", name, team });
  };

  return (
    <div className="popup">
      <div className="popup-inner join-box">
        <h1>Room {code}</h1>
        {needJoin.reason === "seat-gone" && <p className="hint">Your previous seat was removed. Pick a nickname to join again.</p>}
        <form onSubmit={submit}>
          <input
            className="input-box"
            value={name}
            maxLength={24}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nickname"
            autoFocus
            required
          />
          <div className="team-pick">
            {["red", "blue", "spectator"].map((t) => (
              <label key={t} className={`${t}-text`}>
                <input type="radio" name="team" value={t} checked={team === t} onChange={() => setTeam(t)} /> {t === "spectator" ? "Watch" : t === "red" ? "Red" : "Blue"}
              </label>
            ))}
          </div>
          <button className="button" type="submit">
            Join
          </button>
        </form>

        {needJoin.seats.length > 0 && (
          <div className="reclaim">
            <p>Were you already playing? Reclaim your seat:</p>
            {reclaim?.state === "pending" ? (
              <p>Waiting for the host to approve “{reclaim.seatName}”…</p>
            ) : (
              <>
                {reclaim?.state === "denied" && <p className="hint">The host declined that request.</p>}
                {needJoin.seats.map((s) => (
                  <button key={s.id} className="seat-button" type="button" onClick={() => send({ t: "reclaim", seatId: s.id, name })}>
                    {s.name} <span className={`${s.team}-text`}>({s.team})</span>
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
