import { describe, expect, it } from "vitest";
import { EMPTY_MS, MAX_AGE_MS, MIRROR_ERROR, Room } from "../src/room";
import { connect, drop, FakeCtx, fakePortal, makeRoom } from "./fakes";

const state = (ws: { last: (t: string) => any }) => ws.last("state");
async function screen(room: Room, ctx: FakeCtx, host: boolean) {
  const c = connect(room, ctx, { host });
  await c.send({ t: "hello" });
  return c;
}
/** Scan the display's QR code for `team` on a new phone. */
async function rep(room: Room, ctx: FakeCtx, host: { ws: { last: (t: string) => any } }, team: string, name = "") {
  const c = await screen(room, ctx, false);
  await c.send({ t: "claim-rep", team, token: state(host.ws).repLinks[team], name });
  const r = c.ws.last("rep");
  expect(r).toMatchObject({ team });
  return { ...c, cred: { team, id: r.id as string, secret: r.secret as string } };
}
const clue = (word: string, num: number, s: any) => ({ t: "clue", word, num, turn: s.board.turnId });
const approve = (s: any) => ({ t: "approve", turn: s.board.turnId });
const reject = (s: any) => ({ t: "reject", turn: s.board.turnId });
/** Pick a clue word from the fixture whose top match is a card of the given team. */
function clueFor(board: any, team: string): string {
  const byWord: Record<string, string> = { dog: "pet", cat: "pet", apple: "food", bread: "food", cheese: "food", car: "drive", truck: "drive", train: "drive", rain: "weather", snow: "weather", storm: "weather" };
  const card = board.cards.find((c: any) => c.type === team && !c.revealed && byWord[c.w]);
  return card ? byWord[card.w] : "pet";
}

describe("room durable object (display + team representatives)", () => {
  it("deals a board on first hello; vectors stay server-side", async () => {
    const { room, ctx } = await makeRoom();
    const h = await screen(room, ctx, true);
    const s = state(h.ws);
    expect(s.you).toEqual({ host: true, rep: null });
    expect(s.repLinks.red).toMatch(/^[\w-]{8}$/);
    expect(s.reps).toEqual({ red: null, blue: null });
    expect(s.board.cards).toHaveLength(25);
    expect(s.board.cards[0]).not.toHaveProperty("v");
    expect(s).not.toHaveProperty("seats");
    expect(ctx.alarm).toBe(room.state.openedAt + MAX_AGE_MS);
  });

  it("host clue: the computer reveals the closest cards at once and passes the turn; mirrors see it live", async () => {
    const { room, ctx } = await makeRoom();
    const h = await screen(room, ctx, true);
    const m = await screen(room, ctx, false);
    const b0 = state(h.ws).board;
    const word = clueFor(b0, b0.turn);
    await h.send(clue(word, 1, state(h.ws)));
    const b1 = state(h.ws).board;
    expect(b1.cards.filter((c: any) => c.revealed)).toHaveLength(1);
    expect(b1.clues[0]).toMatchObject({ team: b0.turn, word, num: 1 });
    if (!b1.ended) expect(b1.turn).not.toBe(b0.turn);
    expect(state(m.ws).board).toEqual(b1);
    expect(state(m.ws).you).toEqual({ host: false, rep: null });
    expect(state(m.ws).repLinks).toBeNull(); // mirrors never see the QR tokens
  });

  it("rejects unknown clue words, board words and bad numbers", async () => {
    const { room, ctx } = await makeRoom();
    const h = await screen(room, ctx, true);
    const b = state(h.ws).board;
    await h.send(clue("zzzz", 1, state(h.ws)));
    expect(h.ws.last("error").message).toMatch(/Couldn't find this word/);
    await h.send(clue(b.cards[0].w, 1, state(h.ws)));
    expect(h.ws.last("error").message).toMatch(/board/);
    await h.send(clue("pet", 99, state(h.ws)));
    expect(h.ws.last("error").message).toMatch(/between 1 and/);
    expect(room.state.board!.clues).toHaveLength(0);
  });

  it("only the host can send game actions: a mirror's actions are rejected and change nothing", async () => {
    const { room, ctx } = await makeRoom();
    const h = await screen(room, ctx, true);
    const m = await screen(room, ctx, false);
    const before = structuredClone(room.state);
    h.ws.clear();
    for (const msg of [
      { t: "clue", word: "pet", num: 1 },
      { t: "new-board" },
      { t: "reset" },
      { t: "end" },
      // old seat-based messages are gone for everyone
      { t: "join", name: "x", team: "red" },
      { t: "team", team: "blue" },
    ]) {
      m.ws.clear();
      await m.send(msg);
      expect(m.ws.last("error").message).toBe(MIRROR_ERROR);
      expect(m.ws.last("state")).toBeUndefined();
    }
    expect(room.state.board).toEqual(before.board);
    expect(room.state.scores).toEqual(before.scores);
    expect(room.state.ended).toBe(false);
    expect(h.ws.sent).toEqual([]); // nothing was broadcast
    await h.send({ t: "join", name: "x" });
    expect(h.ws.last("error").message).toBe("Unknown message");
  });

  it("a mirror arriving first only gets the opening deal; it can't re-deal", async () => {
    const { room, ctx } = await makeRoom();
    const m = await screen(room, ctx, false);
    expect(state(m.ws).board.cards).toHaveLength(25);
    expect(state(m.ws).hostOnline).toBe(false);
    await m.send({ t: "hello" });
    expect(room.state.boardNo).toBe(1);
    const h = await screen(room, ctx, true);
    expect(state(h.ws).boardNo).toBe(1);
    expect(state(m.ws).hostOnline).toBe(true);
  });

  it("host refresh restores everything: same board, scores, history and controls", async () => {
    const { room, ctx } = await makeRoom();
    const h = await screen(room, ctx, true);
    const m = await screen(room, ctx, false);
    const b = state(h.ws).board;
    await h.send(clue(clueFor(b, b.turn), 2, state(h.ws)));
    room.state.scores.red = 3;
    const before = structuredClone(room.state);
    await drop(room, h.ws); // refresh: old socket goes away
    expect(state(m.ws).hostOnline).toBe(false);
    expect(room.state.board).toEqual(before.board); // a drop never changes the game
    const h2 = await screen(room, ctx, true);
    const s = state(h2.ws);
    expect(s.you).toEqual({ host: true, rep: null });
    expect(s.repLinks).toEqual(before.joinTokens); // same QR codes after a refresh
    expect(s.board).toEqual(state(m.ws).board);
    expect(s.board.clues).toHaveLength(1);
    expect(s.scores).toEqual({ red: 3, blue: 0 });
    expect(state(m.ws).hostOnline).toBe(true);
    await h2.send({ t: "new-board" });
    expect(state(m.ws).boardNo).toBe(2);
  });

  it("mirror reconnect gets the current state", async () => {
    const { room, ctx } = await makeRoom();
    const h = await screen(room, ctx, true);
    const m = await screen(room, ctx, false);
    await drop(room, m.ws);
    const b = state(h.ws).board;
    await h.send(clue(clueFor(b, b.turn), 1, state(h.ws))); // happens while the mirror is away
    const m2 = await screen(room, ctx, false);
    expect(state(m2.ws).board).toEqual(state(h.ws).board);
    expect(state(m2.ws).board.clues).toHaveLength(1);
    expect(state(m2.ws).hostOnline).toBe(true);
  });

  it("state survives eviction: a new object instance reloads it from storage", async () => {
    const { room, ctx, assets } = await makeRoom();
    const h = await screen(room, ctx, true);
    const board = state(h.ws).board;
    const { room: room2 } = await makeRoom(ctx, assets);
    expect(room2.state.board!.cards.map((c) => c.w)).toEqual(board.cards.map((c: any) => c.w));
  });

  it("loads a room stored by the old seat-based version (keeps board and scores)", async () => {
    const { room, ctx, assets } = await makeRoom();
    await screen(room, ctx, true);
    const old = { ...structuredClone(room.state), v: 1, seats: { a: { id: "a" } }, reclaims: [], scores: { red: 1, blue: 2 } } as any;
    old.board.pending = { team: "red", word: "pet", num: 1 };
    ctx.data.set("state", old);
    const { room: room2 } = await makeRoom(ctx, assets);
    expect(room2.state).toMatchObject({ v: 2, scores: { red: 1, blue: 2 } });
    expect(room2.state).not.toHaveProperty("seats");
    expect(room2.state.board).not.toHaveProperty("pending");
  });

  it("host controls: new board keeps scores, reset clears them, end closes every screen", async () => {
    const { room, ctx } = await makeRoom();
    const h = await screen(room, ctx, true);
    const m = await screen(room, ctx, false);
    room.state.scores.red = 2;
    await h.send({ t: "new-board" });
    expect(state(m.ws)).toMatchObject({ boardNo: 2, scores: { red: 2, blue: 0 } });
    await h.send({ t: "reset" });
    expect(state(m.ws)).toMatchObject({ boardNo: 3, scores: { red: 0, blue: 0 } });
    await h.send({ t: "end" });
    expect(m.ws.last("ended")).toBeTruthy();
    expect(m.ws.closed?.code).toBe(4002);
    const late = connect(room, ctx);
    await late.send({ t: "hello" });
    expect(late.ws.last("ended")).toBeTruthy();
  });

  it("bomb ends the board and scores for the other team", async () => {
    const { room, ctx } = await makeRoom();
    const h = await screen(room, ctx, true);
    const b = room.state.board!;
    // force bombs onto "dog" and "cat" so the clue "pet" hits one first
    for (const c of b.cards) if (c.w === "dog" || c.w === "cat") c.type = "bomb";
    await h.send(clue("pet", 1, state(h.ws)));
    const s = state(h.ws);
    expect(s.board.ended).toBe(true);
    expect(s.board.winner).not.toBe(b.turn);
    expect(s.scores[s.board.winner]).toBe(1);
    await h.send(clue("food", 1, state(h.ws)));
    expect(h.ws.last("error").message).toMatch(/over/);
  });

  it("closes 4 h after the room was created, however active it is (hard cap)", async () => {
    const { room, ctx, portal } = await makeRoom();
    const created = Date.now() - MAX_AGE_MS + 60_000; // portal created it 3 h 59 min ago
    await room.fetch(new Request("https://room/ABCD", { headers: { "x-room-code": "ABCD", "x-room-created": String(created) } }));
    const h = await screen(room, ctx, true);
    expect(room.state.openedAt).toBe(created);
    expect(ctx.alarm).toBe(created + MAX_AGE_MS);
    await room.alarm(); // a minute early: nothing happens
    expect(ctx.data.has("state")).toBe(true);
    await h.send({ t: "new-board" }); // activity doesn't extend it
    expect(ctx.alarm).toBe(created + MAX_AGE_MS);
    room.state.openedAt -= 60_000;
    await room.alarm();
    expect(ctx.data.size).toBe(0);
    expect(h.ws.last("expired")).toBeTruthy();
    expect(JSON.parse(String(portal.calls[0].init.body))).toEqual({ reason: "idle" }); // closed in the portal too
  });

  describe("team representatives", () => {
    it("scanning the QR token binds the phone as that team's representative", async () => {
      const { room, ctx } = await makeRoom();
      const h = await screen(room, ctx, true);
      const m = await screen(room, ctx, false);
      // a mirror without the token (or with the other team's / a made-up one) can't claim
      await m.send({ t: "claim-rep", team: "red", token: "nope" });
      expect(m.ws.last("error").message).toMatch(/no longer valid/);
      await m.send({ t: "claim-rep", team: "red", token: state(h.ws).repLinks.blue });
      expect(m.ws.last("error").message).toMatch(/no longer valid/);
      const r = await rep(room, ctx, h, "red", "  Alice  ");
      expect(state(r.ws).you).toEqual({ host: false, rep: "red" });
      expect(state(r.ws).repLinks).toBeNull();
      expect(state(h.ws).reps).toEqual({ red: { name: "Alice", connected: true }, blue: null });
      expect(state(m.ws).reps.red).toEqual({ name: "Alice", connected: true });
      // the slot is taken: a second phone scanning the same code is refused
      const other = await screen(room, ctx, false);
      await other.send({ t: "claim-rep", team: "red", token: state(h.ws).repLinks.red });
      expect(other.ws.last("error").message).toMatch(/already has a representative/);
      expect(room.state.reps.red!.secretHash).not.toContain(r.cred.secret); // only a hash is stored
    });

    it("only the current team's rep submits, only on their turn; other screens are refused", async () => {
      const { room, ctx } = await makeRoom();
      const h = await screen(room, ctx, true);
      const red = await rep(room, ctx, h, "red");
      const blue = await rep(room, ctx, h, "blue");
      const m = await screen(room, ctx, false);
      const s0 = state(h.ws);
      const turn = s0.board.turn as "red" | "blue";
      const [mine, theirs] = turn === "red" ? [red, blue] : [blue, red];
      await theirs.send(clue(clueFor(s0.board, turn), 1, s0));
      expect(theirs.ws.last("error").message).toMatch(/Waiting for/);
      await m.send(clue(clueFor(s0.board, turn), 1, s0));
      expect(m.ws.last("error").message).toBe(MIRROR_ERROR);
      // the host can't jump in while the team's rep is connected
      await h.send(clue(clueFor(s0.board, turn), 1, s0));
      expect(h.ws.last("error").message).toMatch(/representative gives the clue/);
      expect(room.state.board!.clues).toHaveLength(0);
      await mine.send(clue(clueFor(s0.board, turn), 1, s0));
      expect(room.state.board!.clues).toHaveLength(0); // waits for the other team
      await theirs.send(approve(s0));
      const s1 = state(m.ws);
      expect(s1.board.clues).toHaveLength(1);
      expect(s1.board.clues[0].team).toBe(turn);
      // reps can't use host controls
      await mine.send({ t: "new-board" });
      expect(mine.ws.last("error").message).toMatch(/Only the host/);
      await mine.send({ t: "replace-rep", team: "blue" });
      expect(mine.ws.last("error").message).toMatch(/Only the host/);
      if (!s1.board.ended) {
        // now it's the other team's turn: the first rep is the one refused
        await mine.send(clue(clueFor(s1.board, s1.board.turn), 1, s1));
        expect(mine.ws.last("error").message).toMatch(/Waiting for/);
      }
    });

    it("double Submit is idempotent (turn id)", async () => {
      const { room, ctx } = await makeRoom();
      const h = await screen(room, ctx, true);
      const s0 = state(h.ws);
      const r = await rep(room, ctx, h, s0.board.turn);
      const msg = clue(clueFor(s0.board, s0.board.turn), 1, s0);
      await Promise.all([r.send(msg), r.send(msg)]); // two taps racing
      await r.send(msg); // and a late retry
      expect(room.state.pending).toMatchObject({ team: s0.board.turn, num: 1 });
      await Promise.all([h.send(approve(s0)), h.send(approve(s0))]); // the host approves (no other rep), twice
      await r.send(msg);
      expect(room.state.board!.clues).toHaveLength(1);
      expect(r.ws.sent.filter((x: any) => x.t === "error")).toEqual([]);
      await r.send({ t: "clue", word: "pet", num: 1 });
      expect(r.ws.last("error").message).toMatch(/Missing turn/);
    });

    it("refresh / sleep keeps rep rights via the stored secret; a wrong secret doesn't", async () => {
      const { room, ctx } = await makeRoom();
      const h = await screen(room, ctx, true);
      const s0 = state(h.ws);
      const team = s0.board.turn;
      const r = await rep(room, ctx, h, team, "Bo");
      await drop(room, r.ws);
      expect(state(h.ws).reps[team]).toEqual({ name: "Bo", connected: false });
      const again = connect(room, ctx);
      await again.send({ t: "hello", rep: r.cred });
      expect(state(again.ws).you.rep).toBe(team);
      expect(state(h.ws).reps[team].connected).toBe(true);
      await again.send(clue(clueFor(s0.board, team), 1, s0));
      await h.send(approve(s0));
      expect(room.state.board!.clues).toHaveLength(1);
      const thief = connect(room, ctx);
      await thief.send({ t: "hello", rep: { ...r.cred, secret: "guess" } });
      expect(thief.ws.last("rep-revoked")).toBeTruthy();
      expect(state(thief.ws).you.rep).toBeNull();
    });

    it("host fallback: the host submits while the team's rep is absent or disconnected", async () => {
      const { room, ctx } = await makeRoom();
      const h = await screen(room, ctx, true);
      const s0 = state(h.ws);
      await h.send(clue(clueFor(s0.board, s0.board.turn), 1, s0)); // no rep at all yet
      expect(room.state.board!.clues).toHaveLength(1);
      const s1 = state(h.ws);
      if (s1.board.ended) return;
      const r = await rep(room, ctx, h, s1.board.turn);
      await drop(room, r.ws); // rep's phone went to sleep
      await h.send(clue(clueFor(s1.board, s1.board.turn), 1, s1));
      expect(room.state.board!.clues).toHaveLength(2);
    });

    it("host replaces a rep: old phone drops to a mirror, old link dies, new link binds a new phone", async () => {
      const { room, ctx } = await makeRoom();
      const h = await screen(room, ctx, true);
      const s0 = state(h.ws);
      const team = s0.board.turn;
      const oldToken = s0.repLinks[team];
      const r = await rep(room, ctx, h, team);
      await h.send({ t: "replace-rep", team });
      expect(r.ws.last("rep-revoked")).toMatchObject({ team });
      expect(state(r.ws).you.rep).toBeNull();
      const s1 = state(h.ws);
      expect(s1.reps[team]).toBeNull();
      expect(s1.repLinks[team]).not.toBe(oldToken);
      await r.send(clue(clueFor(s1.board, team), 1, s1));
      expect(r.ws.last("error").message).toBe(MIRROR_ERROR);
      // the revoked secret no longer restores anything
      const back = connect(room, ctx);
      await back.send({ t: "hello", rep: r.cred });
      expect(back.ws.last("rep-revoked")).toBeTruthy();
      await back.send({ t: "claim-rep", team, token: oldToken });
      expect(back.ws.last("error").message).toMatch(/no longer valid/);
      const r2 = await rep(room, ctx, h, team, "New");
      expect(state(h.ws).reps[team]).toEqual({ name: "New", connected: true });
      await r2.send(clue(clueFor(s1.board, team), 1, state(r2.ws)));
      await h.send(approve(s1));
      expect(room.state.board!.clues).toHaveLength(1);
    });
  });

  describe("clue approval by the other team", () => {
    async function twoReps() {
      const { room, ctx } = await makeRoom();
      const h = await screen(room, ctx, true);
      const red = await rep(room, ctx, h, "red", "Rae");
      const blue = await rep(room, ctx, h, "blue", "Bo");
      const m = await screen(room, ctx, false);
      const s0 = state(h.ws);
      const turn = s0.board.turn as "red" | "blue";
      const [mine, theirs] = turn === "red" ? [red, blue] : [blue, red];
      return { room, ctx, h, m, s0, turn, mine, theirs };
    }

    it("a rep's clue waits as pending (shown to every screen, without its vector); the other rep approves and it plays", async () => {
      const { room, h, m, s0, turn, mine, theirs } = await twoReps();
      const word = clueFor(s0.board, turn);
      await mine.send(clue(word, 1, s0));
      const p = state(m.ws);
      expect(p.pending).toEqual({ team: turn, word, num: 1, turn: s0.board.turnId, at: expect.any(Number) });
      expect(p.board.clues).toHaveLength(0);
      expect(p.board.cards.filter((c: any) => c.revealed)).toHaveLength(0);
      expect(room.state.pending!.v).toBeTruthy(); // stored for the approval, never sent
      // the proposing rep and mirrors can't approve their own clue
      await mine.send(approve(s0));
      expect(mine.ws.last("error").message).toMatch(/approves/);
      await m.send(approve(s0));
      expect(m.ws.last("error").message).toBe(MIRROR_ERROR);
      expect(room.state.board!.clues).toHaveLength(0);
      await theirs.send(approve(s0));
      const s1 = state(h.ws);
      expect(s1.pending).toBeNull();
      expect(s1.board.clues).toEqual([expect.objectContaining({ team: turn, word, num: 1 })]);
      if (!s1.board.ended) expect(s1.board.turn).not.toBe(turn);
    });

    it("reject: the proposer keeps the turn, sees who rejected it, can't resend that word, and resubmits", async () => {
      const { room, m, s0, turn, mine, theirs } = await twoReps();
      await mine.send(clue("pet", 1, s0));
      await mine.send(clue("food", 1, s0)); // a second clue while one is pending is refused
      expect(mine.ws.last("error").message).toMatch(/waiting for/);
      await theirs.send(reject(s0));
      const r = state(m.ws);
      expect(r.pending).toBeNull();
      expect(r.rejected).toMatchObject({ team: turn, word: "pet", by: turn === "red" ? "blue" : "red", turn: s0.board.turnId });
      expect(r.board.turn).toBe(turn); // the turn is not lost
      expect(r.board.turnId).toBe(s0.board.turnId);
      await theirs.send(approve(s0)); // nothing pending any more: ignored
      expect(room.state.board!.clues).toHaveLength(0);
      await mine.send(clue("pet", 1, r));
      expect(mine.ws.last("error").message).toMatch(/rejected “pet”/);
      await mine.send(clue("food", 2, r));
      expect(state(m.ws).pending).toMatchObject({ word: "food", num: 2 });
      expect(state(m.ws).rejected).toBeNull();
      await theirs.send(approve(r));
      expect(room.state.board!.clues).toEqual([expect.objectContaining({ word: "food", num: 2 })]);
    });

    it("host override: the host approves (or rejects) for an absent or offline rep", async () => {
      const { room, ctx, h, s0, turn, mine, theirs } = await twoReps();
      await drop(room, theirs.ws); // the judging rep's phone sleeps
      await mine.send(clue("pet", 1, s0));
      expect(room.state.pending).toMatchObject({ word: "pet" }); // still waits: the host decides
      await h.send(reject(s0));
      expect(room.state.rejected).toMatchObject({ word: "pet", by: "host" });
      await mine.send(clue("food", 1, s0));
      await h.send(approve(s0));
      expect(room.state.pending).toBeNull();
      expect(room.state.board!.clues).toEqual([expect.objectContaining({ team: turn, word: "food" })]);
      // the pending clue survives a reload of the object (refresh-safe)
      const s1 = state(h.ws);
      if (s1.board.ended) return;
      const back = connect(room, ctx);
      await back.send({ t: "hello", rep: theirs.cred });
      await back.send(clue(clueFor(s1.board, s1.board.turn), 1, s1));
      expect(room.state.pending).toBeTruthy();
      const { room: room2 } = await makeRoom(ctx);
      expect(room2.state.pending).toEqual(room.state.pending);
    });

    it("a stale approve (after the turn changed) is ignored", async () => {
      const { room, h, s0, turn, mine, theirs } = await twoReps();
      await mine.send(clue(clueFor(s0.board, turn), 1, s0));
      await theirs.send(approve(s0));
      const s1 = state(h.ws);
      expect(s1.board.clues).toHaveLength(1);
      if (s1.board.ended) return;
      // next turn: the other team proposes; the old approve (old turn id) arrives late
      await theirs.send(clue(clueFor(s1.board, s1.board.turn), 1, s1));
      expect(room.state.pending).toMatchObject({ turn: s1.board.turnId });
      theirs.ws.clear();
      await mine.send(approve(s0));
      await h.send(approve(s0));
      expect(room.state.pending).toMatchObject({ turn: s1.board.turnId }); // still pending
      expect(room.state.board!.clues).toHaveLength(1);
      expect(mine.ws.sent.filter((x: any) => x.t === "error")).toEqual([]);
      // the fresh approve plays it
      await mine.send(approve(s1));
      expect(room.state.board!.clues).toHaveLength(2);
    });

    it("the host's own clue plays at once when the other team has no connected rep; a new board clears a pending clue", async () => {
      const { room, ctx } = await makeRoom();
      const h = await screen(room, ctx, true);
      const s0 = state(h.ws);
      await h.send(clue(clueFor(s0.board, s0.board.turn), 1, s0));
      expect(room.state.board!.clues).toHaveLength(1);
      await h.send({ t: "new-board" });
      const s1 = state(h.ws);
      await rep(room, ctx, h, s1.board.turn === "red" ? "blue" : "red"); // the judging team has a rep now
      await h.send(clue(clueFor(s1.board, s1.board.turn), 1, s1));
      expect(room.state.pending).toBeTruthy(); // so even the host's clue waits for them
      await h.send({ t: "new-board" });
      expect(state(h.ws).pending).toBeNull();
    });
  });

  describe("host on a phone", () => {
    it("the host can also be a team representative on the same device", async () => {
      const { room, ctx } = await makeRoom();
      const tv = await screen(room, ctx, true);
      const phone = await screen(room, ctx, true); // host's phone, signed in via the portal cookie
      const s0 = state(phone.ws);
      expect(s0.you).toEqual({ host: true, rep: null });
      expect(s0.repLinks).toEqual(state(tv.ws).repLinks); // host phones get the codes too
      const team = s0.board.turn;
      await phone.send({ t: "claim-rep", team, token: s0.repLinks[team], name: "Host" });
      const cred = phone.ws.last("rep");
      expect(state(phone.ws).you).toEqual({ host: true, rep: team });
      // rep rights: submits as the representative
      await phone.send(clue(clueFor(s0.board, team), 1, s0));
      expect(room.state.board!.clues).toHaveLength(1);
      // host rights on the same socket
      await phone.send({ t: "new-board" });
      expect(state(tv.ws).boardNo).toBe(2);
      // a refresh keeps both
      await drop(room, phone.ws);
      const again = connect(room, ctx, { host: true });
      await again.send({ t: "hello", rep: { team: cred.team, id: cred.id, secret: cred.secret } });
      expect(state(again.ws).you).toEqual({ host: true, rep: team });
    });
  });

  describe("self clean-up", () => {
    it("starts the 15-minute timer when the last screen leaves; a reconnect cancels it", async () => {
      const { room, ctx, portal } = await makeRoom();
      const h = await screen(room, ctx, true);
      const m = await screen(room, ctx, false);
      await drop(room, h.ws);
      expect(room.state.emptySince).toBeNull(); // a mirror is still there
      await drop(room, m.ws);
      expect(room.state.emptySince).not.toBeNull();
      expect(ctx.alarm).toBeLessThanOrEqual(Date.now() + EMPTY_MS);
      // phone sleep / refresh: back within 15 minutes
      const back = await screen(room, ctx, false);
      expect(room.state.emptySince).toBeNull();
      await room.alarm(); // the early alarm finds people connected: re-armed, nothing closed
      expect(ctx.data.has("state")).toBe(true);
      expect(ctx.alarm).toBe(room.state.openedAt + MAX_AGE_MS);
      expect(portal.calls).toEqual([]);
      expect(state(back.ws).board.cards).toHaveLength(25);
    });

    it("closes after 15 minutes with nobody connected: portal close + storage wiped", async () => {
      const { room, ctx, portal } = await makeRoom();
      const h = await screen(room, ctx, true);
      await drop(room, h.ws);
      await room.alarm(); // too early: nothing happens
      expect(ctx.data.has("state")).toBe(true);
      room.state.emptySince = Date.now() - EMPTY_MS;
      await room.alarm();
      expect(portal.calls).toHaveLength(1);
      const { url, init } = portal.calls[0];
      expect(url).toBe("https://portal.test/api/rooms/ABCD/close");
      expect(init.method).toBe("POST");
      expect((init.headers as Record<string, string>)["X-Room-Close"]).toBe("s3cret");
      expect(JSON.parse(String(init.body))).toEqual({ reason: "idle" });
      expect(ctx.data.size).toBe(0);
      expect(ctx.alarm).toBeNull();
      const late = connect(room, ctx);
      await late.send({ t: "hello" });
      expect(late.ws.last("ended")).toBeTruthy();
    });

    it("host End room closes immediately for everyone (portal close + wipe); others can't", async () => {
      const { room, ctx, portal } = await makeRoom();
      const h = await screen(room, ctx, true);
      const m = await screen(room, ctx, false);
      const r = await rep(room, ctx, h, "red");
      for (const x of [m, r]) {
        await x.send({ t: "end" });
        expect(x.ws.last("error")).toBeTruthy();
      }
      expect(portal.calls).toEqual([]);
      await h.send({ t: "end" });
      expect(JSON.parse(String(portal.calls[0].init.body))).toEqual({ reason: "ended" });
      for (const x of [h, m, r]) {
        expect(x.ws.last("ended")).toBeTruthy();
        expect(x.ws.closed?.code).toBe(4002);
      }
      expect(ctx.data.size).toBe(0);
      expect(ctx.alarm).toBeNull();
    });

    for (const status of [403, 404, 500, "throw"] as const) {
      it(`tolerates portal ${status} on close and still wipes the room`, async () => {
        const { room, ctx, portal } = await makeRoom(undefined, undefined, fakePortal(status));
        const h = await screen(room, ctx, true);
        await h.send({ t: "end" });
        expect(portal.calls).toHaveLength(1);
        expect(h.ws.last("ended")).toBeTruthy();
        expect(ctx.data.size).toBe(0);
      });
    }

    it("a reused room code (new portal createdAt) starts a clean room", async () => {
      const { room, ctx } = await makeRoom();
      const hdr = (created: string) => new Request("https://room/ABCD", { headers: { "x-room-code": "ABCD", "x-room-created": created } });
      await room.fetch(hdr("1000"));
      const h = await screen(room, ctx, true);
      room.state.scores.red = 4;
      await h.send({ t: "new-board" });
      await room.fetch(hdr("1000")); // same room: untouched
      expect(room.state.scores.red).toBe(4);
      await room.fetch(hdr("2000")); // the code now belongs to a new room
      expect(room.state.scores.red).toBe(0);
      expect(room.state.board).toBeNull();
      expect(room.state.roomCreated).toBe("2000");
    });
  });
});
