import React, { useState } from "react";
import { AllGames } from "./Nav";

// /codenames/ : rooms are created by the portal. Host -> /host/codenames (signs in if
// needed, then "Create room"). The game runs on the host's big screen; each team's
// representative scans a code there with their phone; anyone else can watch by code.
export default function Landing() {
  const [code, setCode] = useState("");
  const [error, setError] = useState(null);

  const watch = (e) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (/^[A-Z0-9]{4,8}$/.test(c)) location.href = `/join/${c}`;
    else setError("Room codes are 4-8 letters or digits.");
  };

  return (
    <div className="landing">
      <header className="landing-top">
        <AllGames />
      </header>
      <main>
        <h1>
          Codenames <span>vs the Computer</span>
        </h1>
        <p className="lead">Give the computer a one-word clue and a number. It reveals the words on the board closest in meaning, using word vectors.</p>

        <ol className="steps">
          <li>
            <b>One big screen.</b> The host opens the room on a TV or laptop that everyone can see.
          </li>
          <li>
            <b>Two representatives.</b> Each team picks one person who scans their team's code with a phone. Only they type the
            team's clue, on their turn.
          </li>
          <li>
            <b>The computer guesses.</b> Everyone watches the big screen as it reveals the words. Reveal all of yours first and
            avoid the assassin.
          </li>
        </ol>

        <div className="landing-actions">
          <a className="btn big" href="/host/codenames">
            Host a game
          </a>
          <form onSubmit={watch} className="watch-form">
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="CODE" maxLength={8} autoCapitalize="characters" aria-label="Room code" />
            <button className="btn ghost" type="submit">
              Watch a room
            </button>
          </form>
        </div>
        {error && <p className="bad">{error}</p>}
        <p className="muted small">
          Representatives don't need a code: they scan the QR code on the host's screen. Watching is read-only. Rooms close when the
          host ends them, after 15 minutes with nobody connected, or 4 hours after they were created.
        </p>
      </main>
    </div>
  );
}
