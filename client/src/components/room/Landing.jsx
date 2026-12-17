import React, { useEffect, useState } from "react";

// /codenames/ : create a room (signed-in hosts, via the portal) or join one by code.
export default function Landing() {
  const [me, setMe] = useState(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/codenames/api/me", { credentials: "same-origin" })
      .then((r) => r.json())
      .then(setMe)
      .catch(() => setMe({ signedIn: false }));
  }, []);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/rooms", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ game: "codenames" }),
      });
      if (r.status === 401 || r.status === 403) throw new Error("Only signed-in hosts can create rooms.");
      if (!r.ok) throw new Error(`Could not create a room (${r.status}).`);
      const room = await r.json();
      location.href = `/codenames/room/${room.code}`;
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  const join = (e) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (/^[A-Z0-9]{4,8}$/.test(c)) location.href = `/codenames/room/${c}`;
    else setError("Room codes are 4-8 letters or digits.");
  };

  return (
    <div className="App">
      <div className="room-message landing">
        <h1>Codenames vs the Computer</h1>
        <p>Give the computer a one-word clue; it guesses the closest words on the board using word vectors.</p>
        {me?.signedIn && (me.roles || []).some((r) => r === "host" || r === "admin") ? (
          <button className="button wide" disabled={busy} onClick={create}>
            Create room
          </button>
        ) : (
          <p className="hint">
            Hosts: <a href="/">sign in on the portal</a> to create a room.
          </p>
        )}
        <form onSubmit={join}>
          <input className="input-box" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Room code" maxLength={8} autoCapitalize="characters" />
          <button className="button" type="submit">Join</button>
        </form>
        {error && <p className="hint">{error}</p>}
      </div>
    </div>
  );
}
