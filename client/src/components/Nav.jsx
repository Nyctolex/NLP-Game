import React, { useEffect, useState } from "react";

/**
 * "← All games": back to the portal's main menu, on every screen. In a live room it asks
 * first; leaving never ends the room or drops a representative's rights.
 */
export function AllGames({ live = false, className = "" }) {
  const onClick = (e) => {
    if (live && !confirm("Leave this room? It stays open for 15 minutes after everyone leaves, and you can come back with the same link.")) e.preventDefault();
  };
  return (
    <a className={`all-games ${className}`} href="/" onClick={onClick}>
      <span aria-hidden="true">←</span> All games
    </a>
  );
}

/** "Are you the host? Sign in" for screens that aren't signed in. */
export function HostSignIn({ code }) {
  return (
    <a className="host-signin" href={`/auth/login?return=${encodeURIComponent(`/codenames/room/${code}`)}`}>
      Are you the host? Sign in
    </a>
  );
}

export function useNarrow(query = "(max-width: 700px)") {
  const get = () => typeof matchMedia === "function" && matchMedia(query).matches;
  const [narrow, setNarrow] = useState(get);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const mq = matchMedia(query);
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return narrow;
}
