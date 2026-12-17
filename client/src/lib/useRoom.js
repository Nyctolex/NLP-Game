// Room connection: one WebSocket to the room's Durable Object with auto-reconnect
// (backoff), heartbeat and wake-up handling. The server decides each connection's role:
// host (portal session cookie), team representative (the secret this phone was given
// when it scanned the display's QR code, kept in localStorage) or read-only mirror.
// It sends the full state on every (re)connect.
import { useCallback, useEffect, useRef, useState } from "react";

const repKey = (code) => `codenames:rep:${code}`;
const stores = () => {
  const out = [];
  try { out.push(localStorage); } catch { /* blocked */ }
  try { out.push(sessionStorage); } catch { /* blocked */ }
  return out;
};
function loadRep(code) {
  for (const s of stores()) {
    try {
      const v = JSON.parse(s.getItem(repKey(code)) || "null");
      if (v && v.team && v.id && v.secret) return v;
    } catch { /* blocked or corrupt */ }
  }
  return null;
}
function saveRep(code, cred) {
  for (const s of stores()) try { s.setItem(repKey(code), JSON.stringify(cred)); } catch { /* blocked */ }
}
function clearRep(code) {
  for (const s of stores()) try { s.removeItem(repKey(code)); } catch { /* blocked */ }
}

const TERMINAL = new Set(["ended", "notfound"]);

/** Host whose portal session expired: refresh it and come back here. */
function refreshHostSession() {
  location.href = `/auth/refresh?return=${encodeURIComponent(location.pathname + location.search)}`;
}

/** GET room info. Returns "notfound" | "ended" | "refresh" | "ok" | "offline" (+ signedIn). */
async function checkRoom(code) {
  try {
    const r = await fetch(`/codenames/api/rooms/${code}`, { credentials: "same-origin" });
    if (r.status === 404) return "notfound";
    if (!r.ok) return "offline";
    const info = await r.json();
    if (info.ended) return "ended";
    if (info.hostSessionExpired) return "refresh";
    return info.signedIn ? "ok" : "ok-guest";
  } catch {
    return "offline";
  }
}

/**
 * A phone without a session cookie may still belong to the host (e.g. they scanned the
 * watch code): ask the portal once, silently, to renew the session from its refresh
 * cookie. POST never redirects, so a real guest just gets a 401. Guarded per room.
 */
async function trySilentRefresh(code) {
  const key = `codenames:refresh-tried:${code}`;
  try {
    if (sessionStorage.getItem(key)) return false;
    sessionStorage.setItem(key, "1");
  } catch {
    return false; // no storage: no loop guard, so don't try
  }
  try {
    const r = await fetch("/auth/refresh", { method: "POST", credentials: "same-origin", headers: { accept: "application/json" } });
    return r.ok && (r.headers.get("content-type") || "").includes("json") && (await r.json()).ok === true;
  } catch {
    return false;
  }
}

export function useRoom(code) {
  const [status, setStatus] = useState("connecting"); // connecting | open | reconnecting | ended | notfound
  const [state, setState] = useState(null);
  const [toast, setToast] = useState(null);
  const [lastError, setLastError] = useState(null);
  const [signedIn, setSignedIn] = useState(false);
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

  const showToast = useCallback((message) => {
    setToast(message);
    clearTimeout(timers.current.toast);
    timers.current.toast = setTimeout(() => setToast(null), 4500);
  }, []);

  const end = useCallback(() => {
    statusRef.current = "ended";
    setStatus("ended");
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
      const rep = loadRep(code);
      ws.send(JSON.stringify({ t: "hello", ...(rep ? { rep } : {}) }));
      clearInterval(timers.current.ping);
      timers.current.ping = setInterval(() => {
        // Detect dead connections (network switch, NAT timeout) and reconnect.
        if (Date.now() - lastPong > 45000) return ws.close();
        if (ws.readyState === WebSocket.OPEN) ws.send("ping");
      }, 15000);
    };

    ws.onmessage = (ev) => {
      lastPong = Date.now();
      if (ev.data === "pong") return;
      let m;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      switch (m.t) {
        case "state":
          setState(m);
          break;
        case "rep":
          saveRep(code, { team: m.team, id: m.id, secret: m.secret });
          break;
        case "rep-revoked":
          if (loadRep(code)) showToast(`This phone is no longer the ${m.team === "blue" ? "Blue" : "Red"} representative.`);
          clearRep(code);
          break;
        case "ended":
        case "expired":
          end();
          break;
        case "error":
          setLastError({ message: m.message, at: Date.now() });
          showToast(m.message);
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
        // Re-check the room (gone? host session expired?) before reconnecting.
        const r = await checkRoom(code);
        if (r === "notfound" || r === "ended") return setStatus(r);
        if (r === "refresh") return refreshHostSession();
        connect();
      }, delay);
    };
  }, [code, end, showToast]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const r = await checkRoom(code);
      if (cancelled) return;
      if (r === "notfound" || r === "ended") return setStatus(r);
      if (r === "refresh") return refreshHostSession();
      setSignedIn(r === "ok" || (r === "ok-guest" && (await trySilentRefresh(code))));
      if (!cancelled) connect();
    })();
    // Sleep / tab back in front / network change -> reconnect now.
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

  /** Host: end the room now. The room closes itself in the portal and on every screen. */
  const endRoom = useCallback(() => {
    send({ t: "end" });
  }, [send]);

  const claimRep = useCallback((team, token, name) => send({ t: "claim-rep", team, token, name }), [send]);

  return { status, state, toast, lastError, signedIn, send, endRoom, claimRep };
}
