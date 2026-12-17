import React, { useEffect, useMemo, useState } from "react";
import GameBoard from "./components/card/GameBoard";
import WordForm from "./components/head/WordForm";
import BoardMap from "./components/boardMap/BoardMap";
import Popup from "./components/popup/Popup";
import JoinScreen from "./components/room/JoinScreen";
import RoomBar from "./components/room/RoomBar";
import Landing from "./components/room/Landing";
import { useRoom } from "./lib/useRoom";
import "./App.css";
import "./components/room/room.css";
import { motion } from "framer-motion";

export class CardTypes {
  static BLUE = "blue";
  static RED = "red";
  static NEUTRAL = "neutral";
  static BOMB = "bomb";
}

function roomCodeFromPath() {
  const m = location.pathname.match(/^\/codenames\/room\/([A-Za-z0-9]{4,8})\/?$/);
  return m ? m[1].toUpperCase() : null;
}

function App() {
  const code = roomCodeFromPath();
  return code ? <RoomGame code={code} /> : <Landing />;
}

function Message({ title, children }) {
  return (
    <div className="App">
      <div className="room-message">
        <h1>{title}</h1>
        {children}
        <p>
          <a href="/codenames/">Back to Codenames</a>
        </p>
      </div>
    </div>
  );
}

function RoomGame({ code }) {
  const room = useRoom(code);
  const { status, state, needJoin } = room;
  const [instructionsPopupTrigger, setInstructionsPopupTrigger] = useState(false);
  const [winningPopupTrigger, setWinningPopupTrigger] = useState(false);
  const [activated, setActivated] = useState(true);

  // Map the server board onto the shape the original components use.
  const gameState = useMemo(() => {
    const b = state?.board;
    if (!b) return { activated };
    return {
      turn: b.turn,
      cards: b.cards.map((c) => ({ title: c.w, description: c.d, type: c.type, marked: c.revealed })),
      markedWords: b.cards.filter((c) => c.revealed).map((c) => c.w),
      ended: b.ended,
      endingReason: b.endingReason,
      victorious: b.winner,
      activated,
    };
  }, [state, activated]);

  const boardKey = state?.board ? `${state.board.id}:${state.board.ended}` : "";
  useEffect(() => {
    if (state?.board?.ended) setWinningPopupTrigger(true);
    else setWinningPopupTrigger(false);
  }, [boardKey]);

  const setGameState = (fn) => {
    const next = typeof fn === "function" ? fn(gameState) : fn;
    if (typeof next.activated === "boolean") setActivated(next.activated);
  };

  if (status === "notfound") return <Message title="Room not found">The room {code} does not exist or has expired.</Message>;
  if (status === "ended") return <Message title="Room ended">The host ended room {code}. Thanks for playing!</Message>;
  if (status === "kicked")
    return (
      <Message title="Removed from room">
        <p>The host removed you from room {code}.</p>
        <button className="button" onClick={room.rejoin}>Join again</button>
      </Message>
    );

  const me = state?.seats.find((s) => s.id === state.you.seatId) || null;
  const isHost = !!state?.you.host;

  return (
    <div className="App">
      {status !== "open" && <div className="reconnecting">{status === "connecting" ? "Connecting…" : "Reconnecting…"}</div>}
      {room.toast && <div className="toast">{room.toast}</div>}

      <Popup trigger={instructionsPopupTrigger} setPopupTrigger={setInstructionsPopupTrigger} activateGame={() => setActivated(true)}>
        <h1>Rules</h1>
        <div className="rules">
          <p>Two teams, red and blue, take turns giving the <b>computer</b> a one-word clue and a number.</p>
          <p>The computer picks the cards whose words are closest in meaning to your clue (GloVe word vectors) and reveals that many.</p>
          <p>The key map in the corner shows every card's colour. Get the computer to reveal all of your team's cards first, and keep it away from the black bomb!</p>
          <p>In a room, anyone on the team whose turn it is can propose a clue; any team mate (or the host) sends it to the computer.</p>
        </div>
      </Popup>

      <Popup trigger={winningPopupTrigger} setPopupTrigger={setWinningPopupTrigger} activateGame={() => setActivated(true)}>
        <h1>Game ended</h1>
        <p>{gameState.endingReason}</p>
      </Popup>

      <RoomBar code={code} state={state} me={me} isHost={isHost} send={room.send} />

      {needJoin && !me && <JoinScreen code={code} needJoin={needJoin} reclaim={room.reclaim} send={room.send} />}

      <div>
        <motion.button
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.9 }}
          disabled={!gameState.activated}
          className="button"
          type="button"
          onClick={() => {
            setActivated(false);
            setInstructionsPopupTrigger(true);
          }}
        >
          Tutorial
        </motion.button>
        {isHost && (
          <motion.button
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            disabled={!gameState.activated}
            className="button"
            type="button"
            onClick={() => room.send({ t: "new-board" })}
          >
            New Game
          </motion.button>
        )}
      </div>

      <GameBoard setGameState={setGameState} gameState={gameState} />

      <div className="game-bottom-container">
        <WordForm CardTypes={CardTypes} gameState={gameState} board={state?.board} me={me} isHost={isHost} send={room.send} />
        {typeof gameState.cards === "undefined" ? "" : <BoardMap gameState={gameState} />}
      </div>
    </div>
  );
}

export default App;
