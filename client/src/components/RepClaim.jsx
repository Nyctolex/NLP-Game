import React, { useState } from "react";
import { TypeBadge } from "./Icons";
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
    <div className={`phone p-${claim.team} claim has-dock`}>
      <div className="phone-nav">
        <AllGames />
      </div>
      <div className="claim-card">
        <TypeBadge type={claim.team} className="claim-badge" />
        <h1>{TEAM_NAME[claim.team]} representative</h1>
        <p>
          Room <b>{code}</b>. This phone sends {TEAM_NAME[claim.team]}'s clues to the Machine and approves the other team's.
          Everyone else watches the big screen.
        </p>
        {tried && room.lastError && <p className="claim-error">{room.lastError.message}</p>}
        {!tried && taken && <p className="claim-error">{TEAM_NAME[claim.team]} already has a representative. The host can replace them.</p>}
        <button className="btn ghost small" type="button" onClick={onWatch}>
          Just watch instead
        </button>
      </div>
      <form onSubmit={submit} className="dock claim-form">
        <label className="field">
          <span>Your name (optional)</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder={`${TEAM_NAME[claim.team]} rep`} autoComplete="nickname" />
        </label>
        <button className="btn submit" type="submit" disabled={!ready}>
          {ready ? `Become ${TEAM_NAME[claim.team]}'s representative` : "Connecting…"}
        </button>
      </form>
    </div>
  );
}
