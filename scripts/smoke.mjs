// End-to-end smoke test over real WebSockets.
//   node scripts/smoke.mjs <base-url> <ROOM> [host-session-jwt]
// e.g. against wrangler dev + scripts/mock-portal.mjs:
//   node scripts/smoke.mjs http://127.0.0.1:18787 ABCD "$(curl -s 127.0.0.1:18788/mock/token | jq -r .token)"
// Without a host token only the guest flows run.
const [base, room, hostToken] = process.argv.slice(2);
if (!base || !room) throw new Error("usage: smoke.mjs <base-url> <ROOM> [host-jwt]");
const wsUrl = `${base.replace(/^http/, "ws")}/codenames/api/rooms/${room}/ws`;

function client(label, cookie) {
  const msgs = [];
  const waiters = [];
  const ws = new WebSocket(wsUrl, cookie ? { headers: { cookie: `alexden_session=${cookie}` } } : undefined);
  ws.onmessage = (e) => {
    const m = e.data === "pong" ? { t: "pong" } : JSON.parse(e.data);
    msgs.push(m);
    for (const w of [...waiters]) if (w.pred(m)) { waiters.splice(waiters.indexOf(w), 1); w.res(m); }
  };
  const opened = new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error(`${label}: ws error`)); });
  const next = (pred, ms = 8000) => {
    const hit = msgs.find(pred);
    if (hit) { msgs.splice(msgs.indexOf(hit), 1); return Promise.resolve(hit); }
    return new Promise((res, rej) => {
      const w = { pred: (m) => pred(m) && (msgs.splice(msgs.indexOf(m), 1), true), res };
      waiters.push(w);
      setTimeout(() => rej(new Error(`${label}: timeout waiting`)), ms);
    });
  };
  const send = (m) => ws.send(typeof m === "string" ? m : JSON.stringify(m));
  const drain = () => msgs.splice(0);
  return { ws, opened, next, send, drain, close: () => ws.close() };
}
const t = (name) => (m) => m.t === name;
const ok = (cond, msg) => { if (!cond) throw new Error(`FAIL: ${msg}`); console.log(`ok - ${msg}`); };

const nick = `smoke${Date.now() % 100000}`;
// 1. guest joins
let g = client("guest");
await g.opened;
g.send({ t: "hello" });
const nj = await g.next(t("need-join"));
ok(Array.isArray(nj.seats), "guest gets need-join with seat list");
const s0 = await g.next(t("state"));
ok(s0.board?.cards?.length === 25, "board has 25 cards");
g.send({ t: "join", name: nick, team: s0.board.turn });
const joined = await g.next(t("joined"));
ok(joined.playerId && joined.token, "join issues playerId + token");
const s1 = await g.next((m) => m.t === "state" && m.you.seatId === joined.playerId);
ok(s1.seats.some((s) => s.id === joined.playerId && s.connected), "seat is connected");

// 2. ping/pong auto-response
g.send("ping");
await g.next(t("pong"));
ok(true, "ping answered");

// 3. propose + confirm (timed)
g.send({ t: "propose", word: "the", num: 1 });
let m = await g.next((x) => x.t === "error" || (x.t === "state" && x.board.pending));
if (m.t === "error") { g.send({ t: "propose", word: "water", num: 1 }); m = await g.next((x) => x.t === "state" && x.board.pending); }
ok(m.board.pending, `clue proposed: ${m.board.pending.word}`);
const t0 = Date.now();
g.send({ t: "confirm" });
const after = await g.next((x) => x.t === "state" && x.board.clues.length > s1.board.clues.length);
const c = after.board.clues.at(-1);
ok(c.guesses.length === 1, `computer guessed "${c.guesses}" for "${c.word}" (${Date.now() - t0} ms round trip)`);

// 4. refresh: drop socket, resume with token -> same seat, same board
const boardBefore = JSON.stringify(after.board);
g.close();
await new Promise((r) => setTimeout(r, 300));
g = client("guest-refresh");
await g.opened;
g.send({ t: "hello", playerId: joined.playerId, token: joined.token });
const s2 = await g.next(t("state"));
ok(s2.you.seatId === joined.playerId, "refresh resumes the same seat without a nickname");
ok(JSON.stringify(s2.board) === boardBefore, "board unchanged across refresh");

// 5. second browser without storage sees the disconnected seat after a drop
g.close();
await new Promise((r) => setTimeout(r, 300));
const fresh = client("fresh");
await fresh.opened;
fresh.send({ t: "hello" });
const nj2 = await fresh.next(t("need-join"));
ok(nj2.seats.some((s) => s.id === joined.playerId), "disconnected seat is listed for reclaim");
fresh.send({ t: "reclaim", seatId: joined.playerId, name: nick });
const pend = await fresh.next(t("reclaim-pending"));
ok(pend.requestId, "reclaim request pending host approval");

if (hostToken) {
  const h = client("host", hostToken);
  await h.opened;
  h.send({ t: "hello" });
  let hs = await h.next(t("state"));
  ok(hs.you.host === true, "host recognised from session cookie");
  if (!hs.you.seatId) {
    const nj3 = await h.next(t("need-join"));
    ok(nj3.host === true, "host need-join");
    h.send({ t: "join", name: `host${nick}`, team: "spectator" });
    await h.next(t("joined"));
  }
  hs = await h.next((x) => x.t === "state" && x.reclaims.length > 0);
  h.send({ t: "approve", requestId: hs.reclaims[0].id });
  const rj = await fresh.next(t("joined"));
  ok(rj.playerId === joined.playerId, "host approved reclaim; same seat");
  // host refresh keeps controls and board
  const boardId = hs.board.id;
  h.close();
  await new Promise((r) => setTimeout(r, 300));
  const h2 = client("host-refresh", hostToken);
  await h2.opened;
  h2.send({ t: "hello" });
  const hj = await h2.next(t("joined"));
  const hs2 = await h2.next((x) => x.t === "state" && x.you.seatId === hj.playerId);
  ok(hs2.you.host && hs2.board.id === boardId, "host refresh: same seat, controls, same board");
  // kick
  h2.send({ t: "kick", playerId: joined.playerId });
  await fresh.next(t("kicked"));
  ok(true, "host kick removes the guest");
  h2.close();
} else {
  // clean up: cancel by leaving from the reclaiming socket is not possible; just close
  console.log("(no host token: skipped host approval / host refresh / kick)");
}
fresh.close();
console.log("smoke test passed");
process.exit(0);
