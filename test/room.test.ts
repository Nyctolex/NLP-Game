import { describe, expect, it } from "vitest";
import { IDLE_MS, Room } from "../src/room";
import { connect, drop, FakeCtx, makeRoom } from "./fakes";

async function joined(room: Room, ctx: FakeCtx, name: string, team = "red", opts: { host?: boolean; sub?: string } = {}) {
  const c = connect(room, ctx, opts);
  await c.send({ t: "hello" });
  await c.send({ t: "join", name, team });
  const j = c.ws.last("joined");
  expect(j).toBeTruthy();
  return { ...c, playerId: j.playerId as string, token: j.token as string };
}
const state = (ws: { last: (t: string) => any }) => ws.last("state");
/** Pick a clue word from the fixture whose top match is a given card type. */
function clueFor(board: any, team: string): string {
  const byWord: Record<string, string> = { dog: "pet", cat: "pet", apple: "food", bread: "food", cheese: "food", car: "drive", truck: "drive", train: "drive", rain: "weather", snow: "weather", storm: "weather" };
  const card = board.cards.find((c: any) => c.type === team && !c.revealed && byWord[c.w]);
  return card ? byWord[card.w] : "pet";
}

describe("room durable object", () => {
  it("deals a board on first hello and asks for a nickname", async () => {
    const { room, ctx } = await makeRoom();
    const a = connect(room, ctx);
    await a.send({ t: "hello" });
    expect(a.ws.last("need-join")).toMatchObject({ reason: "new", seats: [] });
    const s = state(a.ws);
    expect(s.board.cards).toHaveLength(25);
    expect(s.board.cards[0]).not.toHaveProperty("v"); // vectors stay server-side
    expect(ctx.alarm).toBeGreaterThan(Date.now() + IDLE_MS - 5000);
  });

  it("join -> propose -> confirm: the computer reveals the closest cards and passes the turn", async () => {
    const { room, ctx } = await makeRoom();
    const host = await joined(room, ctx, "Host", "red", { host: true, sub: "host-sub" });
    const b0 = state(host.ws).board;
    await host.send({ t: "team", team: b0.turn });
    const guest = await joined(room, ctx, "Guest", b0.turn);
    const word = clueFor(b0, b0.turn);
    await guest.send({ t: "propose", word, num: 1 });
    const p = state(host.ws).board.pending;
    expect(p).toMatchObject({ word, num: 1, team: b0.turn, byName: "Guest" });
    await guest.send({ t: "confirm" });
    const b1 = state(guest.ws).board;
    expect(b1.pending).toBeNull();
    expect(b1.cards.filter((c: any) => c.revealed)).toHaveLength(1);
    expect(b1.clues[0]).toMatchObject({ word, num: 1, by: "Guest" });
    if (!b1.ended) expect(b1.turn).not.toBe(b0.turn);
  });

  it("rejects unknown clue words, board words and out-of-turn proposals", async () => {
    const { room, ctx } = await makeRoom();
    const h = await joined(room, ctx, "H", "red", { host: true, sub: "s" });
    const b = state(h.ws).board;
    const wrong = await joined(room, ctx, "W", b.turn === "red" ? "blue" : "red");
    await wrong.send({ t: "propose", word: "pet", num: 1 });
    expect(wrong.ws.last("error").message).toMatch(/turn/);
    const right = await joined(room, ctx, "R", b.turn);
    await right.send({ t: "propose", word: "zzzz", num: 1 });
    expect(right.ws.last("error").message).toMatch(/Couldn't find this word/);
    await right.send({ t: "propose", word: b.cards[0].w, num: 1 });
    expect(right.ws.last("error").message).toMatch(/board/);
    await right.send({ t: "propose", word: "pet", num: 99 });
    expect(right.ws.last("error").message).toMatch(/between 1 and/);
  });

  it("refresh mid-game restores the same seat, team and board", async () => {
    const { room, ctx } = await makeRoom();
    const h = await joined(room, ctx, "Host", "red", { host: true, sub: "hs" });
    const b = state(h.ws).board;
    const g = await joined(room, ctx, "Guest", b.turn);
    await g.send({ t: "propose", word: clueFor(b, b.turn), num: 2 });
    const before = state(h.ws).board;
    await drop(room, g.ws); // refresh: old socket goes away
    const again = connect(room, ctx);
    await again.send({ t: "hello", playerId: g.playerId, token: g.token });
    expect(again.ws.last("need-join")).toBeUndefined();
    const s = state(again.ws);
    expect(s.you.seatId).toBe(g.playerId);
    expect(s.seats.find((x: any) => x.id === g.playerId)).toMatchObject({ name: "Guest", team: b.turn, connected: true });
    expect(s.board).toEqual(before); // pending clue survived too
  });

  it("state survives eviction: a new object instance reloads it from storage", async () => {
    const { room, ctx, assets } = await makeRoom();
    const h = await joined(room, ctx, "Host", "blue", { host: true, sub: "hs" });
    const board = state(h.ws).board;
    const { room: room2 } = await makeRoom(ctx, assets);
    expect(room2.state.board!.cards.map((c) => c.w)).toEqual(board.cards.map((c: any) => c.w));
    expect(Object.values(room2.state.seats).map((s) => s.name)).toEqual(["Host"]);
  });

  it("a dropped connection only greys the seat out; the game is untouched", async () => {
    const { room, ctx } = await makeRoom();
    const h = await joined(room, ctx, "Host", "red", { host: true, sub: "hs" });
    const b = state(h.ws).board;
    const g = await joined(room, ctx, "Guest", b.turn);
    await g.send({ t: "propose", word: clueFor(b, b.turn), num: 1 });
    const before = structuredClone(room.state);
    h.ws.clear();
    await drop(room, g.ws);
    const s = state(h.ws);
    expect(s.seats.find((x: any) => x.id === g.playerId)).toMatchObject({ name: "Guest", connected: false });
    expect(room.state.board).toEqual(before.board);
    expect(room.state.seats).toEqual(before.seats);
  });

  it("leave removes your own seat; kick removes someone else's and closes them", async () => {
    const { room, ctx } = await makeRoom();
    const h = await joined(room, ctx, "Host", "red", { host: true, sub: "hs" });
    const a = await joined(room, ctx, "Leaver", "blue");
    const k = await joined(room, ctx, "Kicked", "blue");
    await a.send({ t: "leave" });
    expect(a.ws.last("left")).toBeTruthy();
    expect(room.state.seats[a.playerId]).toBeUndefined();
    expect(a.ws.closed).toBeNull(); // can rejoin from the same tab

    await k.send({ t: "kick", playerId: h.playerId });
    expect(k.ws.last("error").message).toMatch(/host/i);
    await h.send({ t: "kick", playerId: k.playerId });
    expect(k.ws.last("kicked")).toBeTruthy();
    expect(k.ws.closed?.code).toBe(4001);
    expect(room.state.seats[k.playerId]).toBeUndefined();
    // a kicked token no longer resumes anything
    const back = connect(room, ctx);
    await back.send({ t: "hello", playerId: k.playerId, token: k.token });
    expect(back.ws.last("need-join").reason).toBe("seat-gone");
    expect(state(h.ws).seats.map((s: any) => s.name)).toEqual(["Host"]);
  });

  it("lost storage: reclaim a disconnected seat with host approval", async () => {
    const { room, ctx } = await makeRoom();
    const h = await joined(room, ctx, "Host", "red", { host: true, sub: "hs" });
    const g = await joined(room, ctx, "Phone", "blue");
    await drop(room, g.ws);
    const fresh = connect(room, ctx); // new browser, nothing in localStorage
    await fresh.send({ t: "hello" });
    const nj = fresh.ws.last("need-join");
    expect(nj.seats).toEqual([{ id: g.playerId, name: "Phone", team: "blue" }]);
    // nickname clash points at reclaiming instead
    await fresh.send({ t: "join", name: "phone", team: "red" });
    expect(fresh.ws.last("error").message).toMatch(/reclaim/);
    await fresh.send({ t: "reclaim", seatId: g.playerId, name: "Phone" });
    const pend = fresh.ws.last("reclaim-pending");
    expect(pend.seatName).toBe("Phone");
    const reqs = state(h.ws).reclaims;
    expect(reqs).toEqual([{ id: pend.requestId, seatId: g.playerId, seatName: "Phone", name: "Phone" }]);
    // guests can't approve
    const other = await joined(room, ctx, "Other", "red");
    await other.send({ t: "approve", requestId: pend.requestId });
    expect(other.ws.last("error").message).toMatch(/host/);
    await h.send({ t: "approve", requestId: pend.requestId });
    const j = fresh.ws.last("joined");
    expect(j.playerId).toBe(g.playerId);
    expect(state(fresh.ws).you.seatId).toBe(g.playerId);
    // the old token is rotated out, the new one works
    const old = connect(room, ctx);
    await old.send({ t: "hello", playerId: g.playerId, token: g.token });
    expect(old.ws.last("need-join").reason).toBe("bad-token");
    await drop(room, fresh.ws);
    const re = connect(room, ctx);
    await re.send({ t: "hello", playerId: j.playerId, token: j.token });
    expect(state(re.ws).you.seatId).toBe(g.playerId);
  });

  it("host can deny a reclaim; connected seats can't be reclaimed", async () => {
    const { room, ctx } = await makeRoom();
    const h = await joined(room, ctx, "Host", "red", { host: true, sub: "hs" });
    const g = await joined(room, ctx, "G", "blue");
    const x = connect(room, ctx);
    await x.send({ t: "hello" });
    await x.send({ t: "reclaim", seatId: g.playerId });
    expect(x.ws.last("error").message).toMatch(/connected/);
    await drop(room, g.ws);
    await x.send({ t: "reclaim", seatId: g.playerId });
    await h.send({ t: "deny", requestId: x.ws.last("reclaim-pending").requestId });
    expect(x.ws.last("reclaim-denied")).toBeTruthy();
    expect(state(h.ws).reclaims).toEqual([]);
  });

  it("host refresh: re-recognised by session sub, keeps controls, board continues", async () => {
    const { room, ctx } = await makeRoom();
    const h = await joined(room, ctx, "Host", "red", { host: true, sub: "host-sub" });
    const g = await joined(room, ctx, "Guest", "blue");
    const board = state(h.ws).board;
    await drop(room, h.ws);
    // New tab, even with no stored token: cookie says sub == hostSub.
    const h2 = connect(room, ctx, { host: true, sub: "host-sub" });
    await h2.send({ t: "hello" });
    const j = h2.ws.last("joined");
    expect(j.playerId).toBe(h.playerId);
    const s = state(h2.ws);
    expect(s.you).toEqual({ seatId: h.playerId, host: true });
    expect(s.board).toEqual(board);
    expect(state(g.ws).seats.find((x: any) => x.id === h.playerId).connected).toBe(true);
    await h2.send({ t: "new-board" });
    expect(state(g.ws).boardNo).toBe(2);
    // a guest presenting the host's token from another browser still is not host
    const fake = connect(room, ctx, { host: false });
    await fake.send({ t: "hello", playerId: j.playerId, token: j.token });
    await fake.send({ t: "new-board" });
    expect(fake.ws.last("error").message).toMatch(/Only the host/);
  });

  it("host controls: new board keeps scores, reset clears them, end closes everyone", async () => {
    const { room, ctx } = await makeRoom();
    const h = await joined(room, ctx, "Host", "red", { host: true, sub: "hs" });
    const g = await joined(room, ctx, "G", "red");
    await g.send({ t: "new-board" });
    expect(g.ws.last("error").message).toMatch(/Only the host/);
    room.state.scores.red = 2;
    await h.send({ t: "new-board" });
    expect(state(g.ws)).toMatchObject({ boardNo: 2, scores: { red: 2, blue: 0 } });
    await h.send({ t: "reset" });
    expect(state(g.ws)).toMatchObject({ boardNo: 3, scores: { red: 0, blue: 0 } });
    expect(Object.keys(room.state.seats)).toHaveLength(2); // reset never removes seats
    await h.send({ t: "end" });
    expect(g.ws.last("ended")).toBeTruthy();
    expect(g.ws.closed?.code).toBe(4002);
    const late = connect(room, ctx);
    await late.send({ t: "hello" });
    expect(late.ws.last("ended")).toBeTruthy();
  });

  it("bomb ends the board and scores for the other team", async () => {
    const { room, ctx } = await makeRoom();
    const h = await joined(room, ctx, "Host", "red", { host: true, sub: "hs" });
    const b = room.state.board!;
    // force bombs onto "dog" and "cat" so the clue "pet" hits one first
    for (const c of b.cards) if (c.w === "dog" || c.w === "cat") c.type = "bomb";
    await h.send({ t: "team", team: b.turn });
    await h.send({ t: "propose", word: "pet", num: 1 });
    await h.send({ t: "confirm" });
    const s = state(h.ws);
    expect(s.board.ended).toBe(true);
    expect(s.board.winner).not.toBe(b.turn);
    expect(s.scores[s.board.winner]).toBe(1);
  });

  it("deletes everything after 12 h idle (alarm)", async () => {
    const { room, ctx } = await makeRoom();
    const h = await joined(room, ctx, "Host", "red", { host: true, sub: "hs" });
    await room.alarm(); // not idle yet: re-armed
    expect(ctx.data.has("state")).toBe(true);
    room.state.lastActivity = Date.now() - IDLE_MS - 1;
    await room.alarm();
    expect(ctx.data.size).toBe(0);
    expect(h.ws.last("expired")).toBeTruthy();
  });
});
