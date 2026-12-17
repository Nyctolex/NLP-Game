import React, { useState } from "react";

// /codenames/ : rooms are created by the portal. Host -> /host/codenames (signs in if
// needed, then "Create room"); guests join by code via the portal's /join/<CODE>.
export default function Landing() {
  const [code, setCode] = useState("");
  const [error, setError] = useState(null);

  const join = (e) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (/^[A-Z0-9]{4,8}$/.test(c)) location.href = `/join/${c}`;
    else setError("Room codes are 4-8 letters or digits.");
  };

  return (
    <div className="App">
      <div className="room-message landing">
        <h1>Codenames vs the Computer</h1>
        <p>Give the computer a one-word clue; it guesses the closest words on the board using word vectors.</p>
        <a className="button wide landing-button" href="/host/codenames">
          Host a game
        </a>
        <form onSubmit={join} className="landing-join">
          <input
            className="input-box"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Room code"
            maxLength={8}
            autoCapitalize="characters"
            aria-label="Room code"
          />
          <button className="button wide" type="submit">
            Join with a code
          </button>
        </form>
        {error && <p className="hint">{error}</p>}
        <p className="hint">
          Or use the join box on the <a href="/">portal</a>.
        </p>
      </div>
    </div>
  );
}
