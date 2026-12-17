import React, { useState } from "react";
import { AllGames } from "./Nav";
import { Chip, MachineEye, TypeBadge, TypeIcon } from "./Icons";

const DEMO = [
  { w: "desert", pick: false, type: "neutral" },
  { w: "wave", pick: 0, type: "blue" },
  { w: "piano", pick: false, type: "red" },
  { w: "candle", pick: false, type: "bomb" },
  { w: "harbor", pick: false, type: "red" },
  { w: "ship", pick: 1, type: "blue" },
];

/** The hero: the Machine reads the clue "ocean 2" and flips two cards (plays once on load). */
function MachineDemo() {
  return (
    <figure className="demo" aria-label="Example: for the clue ocean, 2, the Machine flips wave and ship.">
      <div className="demo-head" aria-hidden="true">
        <MachineEye mood="sly" className="demo-eye" />
        <div className="envelope demo-env">
          <span className="env-word demo-type">ocean</span>
          <Chip tone="gold" className="env-chip demo-num">
            2
          </Chip>
        </div>
      </div>
      <div className="demo-felt" aria-hidden="true">
        <div className="demo-tray keyed">
          {DEMO.map((c) => (
            <div key={c.w} className={`card demo-card ${c.pick !== false ? `demo-pick t-${c.type}` : "is-hidden"}`} style={{ "--k": c.pick === false ? 0 : c.pick }}>
              <span className="card-inner">
                <span className="face front">
                  <TypeBadge type={c.type} />
                  <span className="fit card-word">{c.w}</span>
                </span>
                {c.pick !== false && (
                  <span className="face back">
                    <TypeIcon type={c.type} className="mark" />
                    <TypeBadge type={c.type} />
                    <span className="card-tag">Pick {c.pick + 1}</span>
                    <span className="fit card-word">{c.w}</span>
                  </span>
                )}
              </span>
            </div>
          ))}
          <span className="searchlight demo-light" aria-hidden="true">
            <i />
          </span>
        </div>
      </div>
    </figure>
  );
}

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
      <main className="landing-main">
        <section className="hero">
          <div className="hero-copy">
            <h1 className="title">
              <span className="title-name">Codenames</span>
              <span className="title-sub">vs The Machine</span>
            </h1>
            <p className="lead">
              Give the Machine a one-word clue and a number. It flips the cards closest in meaning, using word vectors. Beat the
              other team to all of your words, and keep the Machine off the assassin.
            </p>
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
          </div>
          <MachineDemo />
        </section>

        <ol className="steps">
          <li>
            <b>One big screen.</b> The host opens the room on a TV or laptop that everyone can see.
          </li>
          <li>
            <b>One phone per team.</b> Each team's representative scans their team's code and sends the team's clues from their
            phone. The other team approves each clue.
          </li>
          <li>
            <b>The Machine guesses.</b> The room watches it flip the cards one by one. Reveal all of yours first.
          </li>
        </ol>
        <p className="fineprint">
          Representatives don't need a code: they scan the QR code on the host's screen. Watching is read-only. Rooms close when the
          host ends them, after 15 minutes with nobody connected, or 4 hours after they were created.
        </p>
      </main>
    </div>
  );
}
