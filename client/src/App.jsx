import React, { useEffect, useState } from "react";
import Display from "./components/Display";
import RepPhone, { HostPhone } from "./components/RepPhone";
import { AllGames, useNarrow } from "./components/Nav";
import RepClaim from "./components/RepClaim";
import Landing from "./components/Landing";
import { MachineEye } from "./components/Icons";
import { useRoom } from "./lib/useRoom";
import { clearFragment, repFragment } from "./lib/game";
import "@fontsource/limelight/400.css";
import "@fontsource/bebas-neue/400.css";
import "@fontsource-variable/outfit/index.css";
import "./styles.css";

function roomCodeFromPath() {
  const m = location.pathname.match(/^\/codenames\/room\/([A-Za-z0-9]{4,8})\/?$/);
  return m ? m[1].toUpperCase() : null;
}

export default function App() {
  const code = roomCodeFromPath();
  return code ? <RoomPage code={code} /> : <Landing />;
}

function Message({ title, children }) {
  return (
    <div className="landing">
      <header className="landing-top">
        <AllGames />
      </header>
      <main className="message">
        <MachineEye mood="off" className="message-eye" />
        <h1>{title}</h1>
        <p className="lead">{children}</p>
        <a className="btn big" href="/codenames/">
          Codenames home
        </a>
      </main>
    </div>
  );
}

function RoomPage({ code }) {
  const room = useRoom(code);
  const { status, state } = room;
  const [claim, setClaim] = useState(repFragment);
  const narrow = useNarrow();
  const [bigScreen, setBigScreen] = useState(false); // host on a phone chose the display view

  // Once this phone is the representative (or was already), drop the token from the URL.
  useEffect(() => {
    if (claim && state?.you.rep === claim.team) {
      clearFragment();
      setClaim(null);
    }
  }, [claim, state?.you.rep]);

  if (status === "notfound") return <Message title="Room not found">The room {code} does not exist or has expired.</Message>;
  if (status === "ended") return <Message title="This room has ended">Room {code} is closed. Thanks for playing!</Message>;

  let view;
  if (claim && state?.you.rep !== claim.team) {
    view = (
      <RepClaim
        code={code}
        claim={claim}
        room={room}
        onWatch={() => {
          clearFragment();
          setClaim(null);
        }}
      />
    );
  } else if (state?.you.rep && !bigScreen) view = <RepPhone code={code} room={room} onBigScreen={() => setBigScreen(true)} />;
  else if (state?.you.host && narrow && !bigScreen) view = <HostPhone code={code} room={room} onBigScreen={() => setBigScreen(true)} />;
  else
    view = (
      <Display code={code} room={room} onPhoneView={state?.you.host && (narrow || state.you.rep) ? () => setBigScreen(false) : undefined} />
    );

  return (
    <>
      {status !== "open" && (
        <div className="banner" role="status">
          {status === "connecting" ? "Connecting…" : "Reconnecting…"}
        </div>
      )}
      {room.toast && (
        <div className="toast" role="alert">
          {room.toast}
        </div>
      )}
      {view}
    </>
  );
}
