// End-to-end smoke test over real WebSockets.
//   node scripts/smoke.mjs <base-url> <ROOM> [host-session-jwt]
// e.g. against wrangler dev + scripts/mock-portal.mjs:
//   node scripts/smoke.mjs http://127.0.0.1:18787 ABCD "$(curl -s 127.0.0.1:18788/mock/token | jq -r .token)"
// Without a host token only the mirror (read-only) flows run.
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 1. a mirror (no session) connects and gets the board, read-only
const mirror = client("mirror");
await mirror.opened;
mirror.send({ t: "hello" });
const s0 = await mirror.next(t("state"));
ok(s0.board?.cards?.length === 25, "mirror receives the board (25 cards)");
ok(s0.you.host === false, "mirror is not the host");
mirror.send("ping");
await mirror.next(t("pong"));
ok(true, "ping answered");
mirror.send({ t: "clue", word: "water", num: 1 });
ok(/read-only/.test((await mirror.next(t("error"))).message), "mirror's clue is refused");
mirror.send({ t: "new-board" });
ok(/read-only/.test((await mirror.next(t("error"))).message), "mirror's new-board is refused");

if (hostToken) {
  // 2. host gives a clue; the Machine reveals at once; the mirror sees it live
  let h = client("host", hostToken);
  await h.opened;
  h.send({ t: "hello" });
  let hs = await h.next(t("state"));
  ok(hs.you.host === true, "host recognised from session cookie");
  if (hs.board.ended) {
    h.send({ t: "new-board" });
    hs = await h.next((x) => x.t === "state" && x.board.id !== hs.board.id);
    ok(!hs.board.ended, "host dealt a new board");
  }
  const before = hs.board.clues.length;
  const t0 = Date.now();
  // no representative yet: the host gives the clue (fallback)
  h.send({ t: "clue", word: "the", num: 1, turn: hs.board.turnId });
  let m = await h.next((x) => x.t === "error" || (x.t === "state" && x.board.clues.length > before));
  if (m.t === "error") { h.send({ t: "clue", word: "water", num: 1, turn: hs.board.turnId }); m = await h.next((x) => x.t === "state" && x.board.clues.length > before); }
  const c = m.board.clues.at(-1);
  ok(c.guesses.length >= 1, `the Machine guessed "${c.guesses}" for "${c.word}" (${Date.now() - t0} ms round trip)`);
  const ms = await mirror.next((x) => x.t === "state" && x.board.id === m.board.id && x.board.clues.length > before);
  ok(JSON.stringify(ms.board) === JSON.stringify(m.board), "mirror sees the same board live");

  // 2b. the current team's representative scans the code and gives the next clue
  if (!m.board.ended) {
    const team = m.board.turn;
    if (m.reps[team]) {
      // left over from an earlier run: the host replaces that representative (new code)
      h.send({ t: "replace-rep", team });
      m = await h.next((x) => x.t === "state" && !x.reps[team]);
      ok(true, `host replaced the old ${team} representative`);
    }
    const rep = client("rep");
    await rep.opened;
    rep.send({ t: "hello" });
    await rep.next(t("state"));
    rep.send({ t: "claim-rep", team, token: m.repLinks[team], name: "smoke" });
    const cred = await rep.next(t("rep"));
    ok(cred.secret && cred.team === team, `phone bound as the ${team} representative`);
    const rs = await rep.next((x) => x.t === "state" && x.you.rep === team);
    h.send({ t: "clue", word: "water", num: 1, turn: rs.board.turnId });
    ok(/representative gives the clue/.test((await h.next(t("error"))).message), "host can't override a connected representative");
    rep.send({ t: "clue", word: "water", num: 1, turn: rs.board.turnId });
    rep.send({ t: "clue", word: "water", num: 1, turn: rs.board.turnId }); // double tap
    const pend = await h.next((x) => x.t === "state" && x.pending?.word === "water");
    ok(pend.board.clues.length === rs.board.clues.length, "representative's clue waits for approval");
    h.send({ t: "approve", turn: rs.board.turnId }); // no rep for the other team: the host approves
    m = await h.next((x) => x.t === "state" && x.board.clues.length === rs.board.clues.length + 1);
    await sleep(500);
    const most = Math.max(...[m, ...h.drain().filter((x) => x.t === "state")].map((x) => (x.board.id === m.board.id ? x.board.clues.length : 0)));
    ok(most === rs.board.clues.length + 1, "representative's clue applied once (double Submit ignored)");
    rep.close();
  }

  // 3. host refresh: new socket, same cookie -> same board, still host
  const boardBefore = JSON.stringify(m.board);
  h.close();
  await sleep(300);
  h = client("host-refresh", hostToken);
  await h.opened;
  h.send({ t: "hello" });
  const hs2 = await h.next(t("state"));
  ok(hs2.you.host && JSON.stringify(hs2.board) === boardBefore, "host refresh restores the board and controls");

  // 4. mirror reconnect gets the current state
  mirror.close();
  await sleep(300);
  const m2 = client("mirror-reconnect");
  await m2.opened;
  m2.send({ t: "hello" });
  const ms2 = await m2.next(t("state"));
  ok(JSON.stringify(ms2.board) === boardBefore && ms2.hostOnline, "mirror reconnect gets the current state");
  m2.close();
  h.close();
} else {
  mirror.close();
  console.log("(no host token: skipped host clue / host refresh / mirror reconnect)");
}
console.log("smoke test passed");
process.exit(0);
