// One Durable Object per room. Holds seats, the board, clue history and scores in
// durable storage; talks to every client over hibernatable WebSockets.
//
// Seats are never removed by a dropped connection: a seat without an open socket is
// merely shown as disconnected. Only the player's own "leave" or the host's "kick"
// removes a seat. Clients resume a seat with {playerId, token}; the host is also
// re-recognised by their portal session (sub) on every connection.
import { dealWords, type DeckMeta, type Team } from "./deck";
import { applyClue, clueError, newBoard, type Board } from "./game";
import { normaliseWord, vecToBase64, VectorStore, type VecMeta } from "./vectors";

export const IDLE_MS = 12 * 60 * 60 * 1000;
export const MAX_NAME = 24;

export type SeatTeam = Team | "spectator";
export interface Seat {
  id: string;
  name: string;
  team: SeatTeam;
  tokenHash: string;
  host: boolean;
  sub: string | null;
  joinedAt: number;
}
export interface Reclaim { id: string; seatId: string; name: string; cid: string; at: number }
export interface RoomState {
  v: 1;
  code: string;
  seats: Record<string, Seat>;
  board: Board | null;
  boardNo: number;
  scores: { red: number; blue: number };
  reclaims: Reclaim[];
  lastActivity: number;
  ended: boolean;
}
export interface Attachment { cid: string; seatId: string | null; host: boolean; sub: string | null }

export interface AssetFetcher { fetch(req: Request | string): Promise<Response> }
export interface RoomEnv { ASSETS: AssetFetcher }

/** The subset of DurableObjectState this class uses (lets tests supply a fake). */
export interface RoomCtx {
  storage: {
    get<T>(key: string): Promise<T | undefined>;
    put<T>(key: string, value: T): Promise<void>;
    deleteAll(): Promise<void>;
    setAlarm(at: number): Promise<void>;
    getAlarm(): Promise<number | null>;
  };
  acceptWebSocket(ws: WebSocket, tags?: string[]): void;
  getWebSockets(tag?: string): WebSocket[];
  blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T>;
  setWebSocketAutoResponse?(pair: unknown): void;
}

const OPEN = 1;
const freshState = (code = ""): RoomState => ({
  v: 1, code, seats: {}, board: null, boardNo: 0, scores: { red: 0, blue: 0 }, reclaims: [], lastActivity: Date.now(), ended: false,
});

export function randomId(bytes = 9): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export async function hashToken(token: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

type Msg = Record<string, unknown> & { t?: unknown };

export class Room {
  state: RoomState = freshState();
  private store: VectorStore | null = null;
  private deckMeta: DeckMeta | null = null;
  private dealing: Promise<void> | null = null;

  constructor(private ctx: RoomCtx, private env: RoomEnv) {
    ctx.blockConcurrencyWhile(async () => {
      this.state = (await ctx.storage.get<RoomState>("state")) ?? freshState();
    });
    // Keepalive pings are answered without waking the object.
    const Pair = (globalThis as { WebSocketRequestResponsePair?: new (a: string, b: string) => unknown }).WebSocketRequestResponsePair;
    if (Pair && ctx.setWebSocketAutoResponse) ctx.setWebSocketAutoResponse(new Pair("ping", "pong"));
  }

  // ---------- HTTP entry (called by the Worker after room lookup + session check) ----------
  async fetch(req: Request): Promise<Response> {
    const code = req.headers.get("x-room-code") ?? "";
    if (req.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return Response.json({ code: this.state.code || code, ended: this.state.ended, boardNo: this.state.boardNo });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.accept(server, {
      cid: randomId(),
      seatId: null,
      host: req.headers.get("x-room-host") === "1",
      sub: req.headers.get("x-session-sub") || null,
    }, code);
    return new Response(null, { status: 101, webSocket: client });
  }

  accept(ws: WebSocket, att: Attachment, code: string): void {
    this.ctx.acceptWebSocket(ws);
    ws.serializeAttachment(att);
    if (!this.state.code && code) this.state.code = code;
  }

  // ---------- WebSocket handlers (hibernation API) ----------
  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    if (typeof data !== "string" || data.length > 4096) return;
    if (data === "ping") return void ws.send("pong");
    let msg: Msg;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    const att = ws.deserializeAttachment() as Attachment;
    try {
      await this.handle(ws, att, msg);
    } catch (e) {
      this.send(ws, { t: "error", message: e instanceof UserError ? e.message : "Something went wrong" });
      if (!(e instanceof UserError)) console.error("room error", e);
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as Attachment | null;
    try { ws.close(); } catch { /* already closed */ }
    if (!att) return;
    const before = this.state.reclaims.length;
    this.state.reclaims = this.state.reclaims.filter((r) => r.cid !== att.cid);
    if (this.state.reclaims.length !== before) await this.save();
    // The seat stays; everyone just sees it greyed out.
    this.broadcast(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  async alarm(): Promise<void> {
    const now = Date.now();
    if (now - this.state.lastActivity >= IDLE_MS - 1000) {
      for (const ws of this.ctx.getWebSockets()) {
        this.send(ws, { t: "expired" });
        try { ws.close(4000, "room expired"); } catch { /* ignore */ }
      }
      await this.ctx.storage.deleteAll();
      this.state = freshState();
    } else {
      await this.ctx.storage.setAlarm(this.state.lastActivity + IDLE_MS);
    }
  }

  // ---------- message dispatch ----------
  async handle(ws: WebSocket, att: Attachment, msg: Msg): Promise<void> {
    if (this.state.ended) {
      this.send(ws, { t: "ended" });
      return;
    }
    const seat = att.seatId ? this.state.seats[att.seatId] ?? null : null;
    switch (msg.t) {
      case "hello": return this.hello(ws, att, msg);
      case "join": return this.join(ws, att, msg);
      case "reclaim": return this.requestReclaim(ws, att, msg);
      case "team": {
        const s = this.need(seat);
        const team = msg.team;
        if (team !== "red" && team !== "blue" && team !== "spectator") throw new UserError("Unknown team");
        s.team = team;
        return this.commit();
      }
      case "leave": {
        const s = this.need(seat);
        delete this.state.seats[s.id];
        this.unbindSeat(s.id, { t: "left" }, false);
        return this.commit();
      }
      case "propose": return this.propose(this.need(seat), att, msg);
      case "confirm": {
        const s = this.need(seat);
        const board = this.needBoard();
        const p = board.pending;
        if (!p) throw new UserError("There is no clue to send");
        if (!att.host && s.team !== p.team) throw new UserError(`Only team ${p.team} can confirm this clue`);
        const next = applyClue(board, p);
        if (next.ended && next.winner) this.state.scores[next.winner]++;
        this.state.board = next;
        return this.commit();
      }
      case "cancel": {
        const s = this.need(seat);
        const p = this.needBoard().pending;
        if (!p) return;
        if (!att.host && s.team !== p.team) throw new UserError(`Only team ${p.team} can cancel this clue`);
        this.state.board!.pending = null;
        return this.commit();
      }
    }
    // Host-only controls below.
    if (!att.host) throw new UserError("Only the host can do that");
    switch (msg.t) {
      case "new-board": await this.deal(true); return this.commit();
      case "reset":
        this.state.scores = { red: 0, blue: 0 };
        await this.deal(true);
        return this.commit();
      case "kick": {
        const target = this.state.seats[String(msg.playerId)];
        if (!target) throw new UserError("No such player");
        if (target.host) throw new UserError("The host can't be kicked");
        delete this.state.seats[target.id];
        this.state.reclaims = this.state.reclaims.filter((r) => r.seatId !== target.id);
        this.unbindSeat(target.id, { t: "kicked" }, true);
        return this.commit();
      }
      case "approve": return this.approveReclaim(String(msg.requestId), msg.seatId ? String(msg.seatId) : null);
      case "deny": {
        const req = this.state.reclaims.find((r) => r.id === msg.requestId);
        if (!req) return;
        this.state.reclaims = this.state.reclaims.filter((r) => r !== req);
        const target = this.socketByCid(req.cid);
        if (target) this.send(target, { t: "reclaim-denied" });
        return this.commit();
      }
      case "end": return this.endRoom();
      default: throw new UserError("Unknown message");
    }
  }

  // ---------- seats ----------
  private async hello(ws: WebSocket, att: Attachment, msg: Msg): Promise<void> {
    this.state.lastActivity = Date.now();
    if (!this.state.board) await this.deal(false);
    const playerId = typeof msg.playerId === "string" ? msg.playerId : "";
    const token = typeof msg.token === "string" ? msg.token : "";
    let seat = playerId ? this.state.seats[playerId] : undefined;
    if (seat && token && (await hashToken(token)) === seat.tokenHash) {
      if (att.host && !seat.host) seat.host = true;
      this.bind(ws, att, seat);
      return this.commit();
    }
    // Host is recognised by their portal session even without (or with a stale) token.
    if (att.host && att.sub) {
      seat = Object.values(this.state.seats).find((s) => s.sub === att.sub);
      if (seat) {
        const fresh = randomId(24);
        seat.tokenHash = await hashToken(fresh);
        this.bind(ws, att, seat);
        this.send(ws, { t: "joined", playerId: seat.id, token: fresh, name: seat.name });
        return this.commit();
      }
    }
    this.send(ws, {
      t: "need-join",
      reason: playerId && !this.state.seats[playerId] ? "seat-gone" : playerId ? "bad-token" : "new",
      host: att.host,
      seats: this.disconnectedSeats(),
    });
    this.sendState(ws);
    await this.save();
  }

  private async join(ws: WebSocket, att: Attachment, msg: Msg): Promise<void> {
    if (att.seatId && this.state.seats[att.seatId]) throw new UserError("You already have a seat");
    const name = typeof msg.name === "string" ? msg.name.trim().replace(/\s+/g, " ").slice(0, MAX_NAME) : "";
    if (!name) throw new UserError("Pick a nickname");
    const clash = Object.values(this.state.seats).find((s) => s.name.toLowerCase() === name.toLowerCase());
    if (clash) {
      throw new UserError(this.connectedSeatIds().has(clash.id)
        ? "That nickname is taken"
        : "That nickname belongs to a disconnected seat - reclaim it below");
    }
    const team = msg.team === "red" || msg.team === "blue" ? msg.team : "spectator";
    const token = randomId(24);
    const seat: Seat = {
      id: randomId(), name, team, tokenHash: await hashToken(token), host: att.host, sub: att.host ? att.sub : null, joinedAt: Date.now(),
    };
    this.state.seats[seat.id] = seat;
    this.bind(ws, att, seat);
    this.send(ws, { t: "joined", playerId: seat.id, token, name });
    return this.commit();
  }

  private async requestReclaim(ws: WebSocket, att: Attachment, msg: Msg): Promise<void> {
    const seat = this.state.seats[String(msg.seatId)];
    if (!seat) throw new UserError("That seat no longer exists");
    if (this.connectedSeatIds().has(seat.id)) throw new UserError("That seat is connected right now");
    const name = typeof msg.name === "string" ? msg.name.trim().slice(0, MAX_NAME) : "";
    this.state.reclaims = this.state.reclaims.filter((r) => r.cid !== att.cid);
    const req: Reclaim = { id: randomId(), seatId: seat.id, name, cid: att.cid, at: Date.now() };
    this.state.reclaims.push(req);
    if (att.host) return this.approveReclaim(req.id, null);
    this.send(ws, { t: "reclaim-pending", requestId: req.id, seatName: seat.name });
    return this.commit();
  }

  private async approveReclaim(requestId: string, assignSeatId: string | null): Promise<void> {
    const req = this.state.reclaims.find((r) => r.id === requestId);
    if (!req) throw new UserError("That request is gone");
    this.state.reclaims = this.state.reclaims.filter((r) => r !== req);
    const ws = this.socketByCid(req.cid);
    const seat = this.state.seats[assignSeatId ?? req.seatId];
    if (!ws || !seat) return this.commit();
    if (this.connectedSeatIds().has(seat.id)) throw new UserError("That seat is connected right now");
    const att = ws.deserializeAttachment() as Attachment;
    const token = randomId(24);
    seat.tokenHash = await hashToken(token);
    this.bind(ws, att, seat);
    this.send(ws, { t: "joined", playerId: seat.id, token, name: seat.name });
    return this.commit();
  }

  private bind(ws: WebSocket, att: Attachment, seat: Seat): void {
    att.seatId = seat.id;
    ws.serializeAttachment(att);
  }

  /** Detach every socket bound to a removed seat (kick closes the connection too). */
  private unbindSeat(seatId: string, notice: object, close: boolean): void {
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Attachment;
      if (att?.seatId !== seatId) continue;
      att.seatId = null;
      ws.serializeAttachment(att);
      this.send(ws, notice);
      if (close) try { ws.close(4001, "kicked"); } catch { /* ignore */ }
    }
  }

  private need(seat: Seat | null): Seat {
    if (!seat) throw new UserError("Join the room first");
    return seat;
  }
  private needBoard(): Board {
    if (!this.state.board) throw new UserError("No board yet");
    return this.state.board;
  }

  // ---------- game ----------
  private async propose(seat: Seat, att: Attachment, msg: Msg): Promise<void> {
    const board = this.needBoard();
    if (!att.host && seat.team !== board.turn) throw new UserError(`It's team ${board.turn}'s turn`);
    const word = normaliseWord(msg.word);
    if (!word) throw new UserError("Clues are a single word (letters only)");
    const num = Number(msg.num);
    const err = clueError(board, word, num);
    if (err) throw new UserError(err);
    const vec = await (await this.vectors()).get(word);
    if (!vec) throw new UserError("Couldn't find this word, please try a different one");
    const now = this.state.board;
    if (!now || now.id !== board.id || now.ended) throw new UserError("The board changed, try again");
    now.pending = { team: now.turn, word, num, by: seat.id, byName: seat.name, v: vecToBase64(vec) };
    return this.commit();
  }

  private async deal(force: boolean): Promise<void> {
    if (this.dealing) return this.dealing;
    if (this.state.board && !force) return;
    this.dealing = (async () => {
      const meta = this.deckMeta ?? (this.deckMeta = await this.assetJson<DeckMeta>("/codenames/data/deck/meta.json"));
      if (!meta) throw new Error("deck meta missing");
      const words = await dealWords(meta, (p) => this.assetJson(p));
      this.state.boardNo++;
      this.state.board = newBoard(this.state.boardNo, words);
    })();
    try {
      await this.dealing;
    } finally {
      this.dealing = null;
    }
  }

  private async vectors(): Promise<VectorStore> {
    if (!this.store) {
      const meta = await this.assetJson<VecMeta>("/codenames/data/vec/meta.json");
      if (!meta) throw new Error("vector meta missing");
      this.store = new VectorStore(meta, async (p) => {
        const r = await this.env.ASSETS.fetch(new Request(`https://assets.local${p}`));
        return r.ok ? r.arrayBuffer() : null;
      });
    }
    return this.store;
  }

  private async assetJson<T>(path: string): Promise<T | null> {
    const r = await this.env.ASSETS.fetch(new Request(`https://assets.local${path}`));
    return r.ok ? ((await r.json()) as T) : null;
  }

  private async endRoom(): Promise<void> {
    for (const ws of this.ctx.getWebSockets()) {
      this.send(ws, { t: "ended" });
      try { ws.close(4002, "room ended"); } catch { /* ignore */ }
    }
    await this.ctx.storage.deleteAll();
    this.state = { ...freshState(this.state.code), ended: true };
    await this.save();
  }

  // ---------- persistence + fan-out ----------
  private async commit(): Promise<void> {
    this.state.lastActivity = Date.now();
    await this.save();
    this.broadcast();
  }

  private async save(): Promise<void> {
    await this.ctx.storage.put("state", this.state);
    const alarm = await this.ctx.storage.getAlarm();
    const due = this.state.lastActivity + IDLE_MS;
    // Re-arm lazily: the alarm handler itself re-checks lastActivity.
    if (alarm === null || alarm < due - 60 * 60 * 1000) await this.ctx.storage.setAlarm(due);
  }

  private openSockets(except?: WebSocket): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => ws !== except && (ws.readyState === undefined || ws.readyState === OPEN));
  }

  connectedSeatIds(except?: WebSocket): Set<string> {
    const ids = new Set<string>();
    for (const ws of this.openSockets(except)) {
      const att = ws.deserializeAttachment() as Attachment | null;
      if (att?.seatId) ids.add(att.seatId);
    }
    return ids;
  }

  private disconnectedSeats() {
    const on = this.connectedSeatIds();
    return Object.values(this.state.seats).filter((s) => !on.has(s.id)).map((s) => ({ id: s.id, name: s.name, team: s.team }));
  }

  private socketByCid(cid: string): WebSocket | undefined {
    return this.openSockets().find((ws) => (ws.deserializeAttachment() as Attachment | null)?.cid === cid);
  }

  view(att: Attachment, except?: WebSocket) {
    const s = this.state;
    const on = this.connectedSeatIds(except);
    const b = s.board;
    return {
      t: "state",
      code: s.code,
      you: { seatId: att.seatId && s.seats[att.seatId] ? att.seatId : null, host: att.host },
      boardNo: s.boardNo,
      scores: s.scores,
      seats: Object.values(s.seats)
        .sort((a, z) => a.joinedAt - z.joinedAt)
        .map((x) => ({ id: x.id, name: x.name, team: x.team, host: x.host, connected: on.has(x.id) })),
      board: b && {
        id: b.id,
        cards: b.cards.map((c) => ({ w: c.w, d: c.d, type: c.type, revealed: c.revealed })),
        turn: b.turn,
        starting: b.starting,
        ended: b.ended,
        winner: b.winner,
        endingReason: b.endingReason,
        clues: b.clues,
        pending: b.pending && { team: b.pending.team, word: b.pending.word, num: b.pending.num, by: b.pending.by, byName: b.pending.byName },
      },
      reclaims: att.host
        ? s.reclaims.map((r) => ({ id: r.id, seatId: r.seatId, seatName: s.seats[r.seatId]?.name ?? "?", name: r.name }))
        : [],
    };
  }

  private sendState(ws: WebSocket, except?: WebSocket): void {
    const att = ws.deserializeAttachment() as Attachment | null;
    if (att) this.send(ws, this.view(att, except));
  }

  broadcast(except?: WebSocket): void {
    for (const ws of this.openSockets(except)) this.sendState(ws, except);
  }

  private send(ws: WebSocket, msg: object): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* socket went away; close handler will clean up */
    }
  }
}

export class UserError extends Error {}
