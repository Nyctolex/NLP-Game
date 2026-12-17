// Room connection: one WebSocket to the room's Durable Object, with seat resume,
// auto-reconnect (backoff), heartbeat, and wake-up handling for phones.
import { useCallback, useEffect, useRef, useState } from "react";

const key = (code) => `codenames:seat:${code}`;

export function loadSeat(code) {
  for (const store of [localStorage, sessionStorage]) {
    try {
      const v = JSON.parse(store.getItem(key(code)) || "null");
      if (v && v.playerId && v.token) return v;
    } catch {
      /* storage blocked */
    }
  }
  return null;
}
function saveSeat(code, seat) {
  for (const store of [localStorage, sessionStorage]) {
    try {
      store.setItem(key(code), JSON.stringify(seat));
    } catch {
      /* storage blocked */
    }
  }
}
function clearSeat(code) {
  for (const store of [localStorage, sessionStorage]) {
    try {
      store.removeItem(key(code));
    } catch {
      /* storage blocked */
    }
  }
}

const TERMINAL = new Set(["kicked", "ended", "notfound"]);

export function useRoom(code) {
  const [status, setStatus] = useState("connecting"); // connecting | open | reconnecting | kicked | ended | notfound | error
  const [state, setState] = useState(null);
  const [needJoin, setNeedJoin] = useState(null); // {seats, host, reason}
  const [reclaim, setReclaim] = useState(null); // {state:"pending"|"denied", seatName}
  const [toast, setToast] = useState(null);
  const wsRef = useRef(null);
  const statusRef = useRef(status);
  const attempts = useRef(0);
  const timers = useRef({});
  statusRef.current = status;

  const send = useCallback((msg) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }, []);

  const connect = useCallback(() => {
    if (TERMINAL.has(statusRef.current)) return;
    const old = wsRef.current;
    if (old && (old.readyState === WebSocket.OPEN || old.readyState === WebSocket.CONNECTING)) return;
    clearTimeout(timers.current.retry);
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}/codenames/api/rooms/${code}/ws`);
    wsRef.current = ws;
    let lastPong = Date.now();

    ws.onopen = () => {
      attempts.current = 0;
      setStatus("open");
      const seat = loadSeat(code);
      ws.send(JSON.stringify({ t: "hello", ...(seat ? { playerId: seat.playerId, token: seat.token } : {}) }));
      clearInterval(timers.current.ping);
      timers.current.ping = setInterval(() => {
        // Detect dead connections (network switch, NAT timeout) and reconnect.
        if (Date.now() - lastPong > 45000) return ws.close();
        if (ws.readyState === WebSocket.OPEN) ws.send("ping");
      }, 15000);
    };

    ws.onmessage = (ev) => {
      if (ev.data === "pong") {
        lastPong = Date.now();
        return;
      }
      lastPong = Date.now();
      let m;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      switch (m.t) {
        case "state":
          setState(m);
          if (m.you.seatId) setNeedJoin(null);
          break;
        case "joined":
          saveSeat(code, { playerId: m.playerId, token: m.token, name: m.name });
          setNeedJoin(null);
          setReclaim(null);
          break;
        case "need-join":
          if (m.reason !== "new") clearSeat(code);
          setNeedJoin({ seats: m.seats, host: m.host, reason: m.reason });
          break;
        case "left":
          clearSeat(code);
          send({ t: "hello" });
          break;
        case "kicked":
          clearSeat(code);
          setStatus("kicked");
          break;
        case "ended":
        case "expired":
          clearSeat(code);
          setStatus("ended");
          break;
        case "reclaim-pending":
          setReclaim({ state: "pending", seatName: m.seatName });
          break;
        case "reclaim-denied":
          setReclaim({ state: "denied" });
          break;
        case "error":
          setToast(m.message);
          clearTimeout(timers.current.toast);
          timers.current.toast = setTimeout(() => setToast(null), 4000);
          break;
        default:
      }
    };

    ws.onclose = () => {
      clearInterval(timers.current.ping);
      if (wsRef.current !== ws) return;
      wsRef.current = null;
      if (TERMINAL.has(statusRef.current)) return;
      setStatus("reconnecting");
      const n = attempts.current++;
      const delay = Math.min(10000, 500 * 2 ** n) * (0.75 + Math.random() * 0.5);
      timers.current.retry = setTimeout(async () => {
        // After a few failures, check whether the room still exists.
        if (n >= 3) {
          try {
            const r = await fetch(`/codenames/api/rooms/${code}`, { credentials: "same-origin" });
            if (r.status === 404) return setStatus("notfound");
          } catch {
            /* offline: keep trying */
          }
        }
        connect();
      }, delay);
    };
  }, [code, send]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(`/codenames/api/rooms/${code}`, { credentials: "same-origin" });
        if (cancelled) return;
        if (r.status === 404) return setStatus("notfound");
        const info = await r.json();
        if (info.ended) return setStatus("ended");
      } catch {
        /* network hiccup: the socket will retry */
      }
      if (!cancelled) connect();
    })();
    // Phones: wake from sleep / tab back in front / network change -> reconnect now.
    const wake = () => {
      const ws = wsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        attempts.current = 0;
        connect();
      } else if (ws.readyState === WebSocket.OPEN) {
        ws.send("ping");
      }
    };
    const onVis = () => document.visibilityState === "visible" && wake();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", wake);
    window.addEventListener("pageshow", wake);
    window.addEventListener("focus", wake);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("online", wake);
      window.removeEventListener("pageshow", wake);
      window.removeEventListener("focus", wake);
      clearTimeout(timers.current.retry);
      clearInterval(timers.current.ping);
      const ws = wsRef.current;
      wsRef.current = null;
      if (ws) ws.close();
    };
  }, [code, connect]);

  const rejoin = useCallback(() => {
    clearSeat(code);
    setStatus("connecting");
    statusRef.current = "connecting";
    setNeedJoin(null);
    connect();
  }, [code, connect]);

  return { status, state, needJoin, reclaim, toast, send, rejoin };
}
