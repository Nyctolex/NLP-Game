import React, { useState } from "react";
import { TypeIcon } from "./Icons";
import { TEAM_NAME } from "../lib/game";
import { AllGames } from "./Nav";

/** Opened from a representative QR code: confirm (optional name) and bind this phone. */
export default function RepClaim({ code, claim, room, onWatch }) {
  const [name, setName] = useState("");
  const [tried, setTried] = useState(false);
  const ready = room.status === "open";
  const taken = room.state?.reps?.[claim.team];

  const submit = (e) => {
    e.preventDefault();
    setTried(true);
    room.claimRep(claim.team, claim.token, name);
  };

  return (
    <div className={`rep-phone p-${claim.team} claim`}>
      <div className="phone-nav">
        <AllGames />
      </div>
      <div className="claim-card">
        <TypeIcon type={claim.team} className="claim-icon" />
        <h1>{TEAM_NAME[claim.team]} representative</h1>
        <p>
          Room <b>{code}</b>. This phone will type {TEAM_NAME[claim.team]}'s clues for the computer. Everyone else watches the big
          screen.
        </p>
        <form onSubmit={submit} className="claim-form">
          <label className="field">
            <span>Your name (optional)</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder={`${TEAM_NAME[claim.team]} rep`} autoComplete="nickname" />
          </label>
          <button className="btn submit" type="submit" disabled={!ready}>
            {ready ? `Become ${TEAM_NAME[claim.team]}'s representative` : "Connecting…"}
          </button>
        </form>
        {tried && room.lastError && <p className="claim-error">{room.lastError.message}</p>}
        {!tried && taken && <p className="claim-error">{TEAM_NAME[claim.team]} already has a representative. The host can replace them.</p>}
        <button className="btn ghost small" type="button" onClick={onWatch}>
          Just watch instead
        </button>
      </div>
    </div>
  );
}
