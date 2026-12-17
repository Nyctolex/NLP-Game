// One Durable Object per room. Holds the board, clue history and scores in durable
// storage and talks to every open screen over hibernatable WebSockets.
//
// Roles (decided per connection):
//  - host: the portal session's sub equals the room's hostSub (checked by the Worker
//    and passed in as x-room-host). The host's screen is the shared display (TV/laptop);
//    any phone signed in as the host gets the host controls too.
//  - representative: one phone per team. The host display shows a QR code per team
//    (`#rep=<team>.<joinToken>`); scanning it binds that phone. The DO then issues a rep
//    secret the phone keeps in localStorage, so refresh/sleep restores rep rights.
//    Only the current team's representative submits the clue (the host can submit as a
//    fallback while that team has no connected representative).
//    A submitted clue is not played straight away: it waits as `pending` until the other
//    team's representative approves it (or rejects it as too close to a board word, e.g.
//    the same root). The host may approve or reject for them. A clue the host typed while
//    the other team has no connected representative is played at once (the host is the
//    only judge in the room then). Rejecting doesn't cost the turn.
//  - mirror: everyone else. Read-only: they receive state, every action is refused.
import { dealWords, type DeckMeta, type Team } from "./deck";
import { applyClue, clueError, newBoard, other, type Board } from "./game";
import { normaliseWord, vecToBase64, VectorStore, type VecMeta } from "./vectors";

/** Hard cap: every room closes 4 h after it was created (same as the portal), active or not. */
export const MAX_AGE_MS = 4 * 60 * 60 * 1000;
/** A room with no connected screen at all (display, reps, mirrors) for 15 min is closed. */
export const EMPTY_MS = 15 * 60 * 1000;

export const MAX_NAME = 24;
export const TEAMS: Team[] = ["red", "blue"];

export interface Rep { id: string; name: string; secretHash: string; joinedAt: number }
/** A clue waiting for the other team's approval (`v` = the clue word's vector, base64 int8). */
export interface PendingClue { team: Team; word: string; num: number; v: string; turn: string; at: number }
/** The last rejected clue of the current turn (shown to the proposing team). */
export interface RejectedClue { team: Team; word: string; num: number; by: Team | "host"; turn: string; at: number }
export interface RoomState {
  v: 2;
  code: string;
  board: Board | null;
  boardNo: number;
  scores: { red: number; blue: number };
  reps: Record<Team, Rep | null>;
  /** The submitted clue waiting for approval, if any (refresh-safe: it lives in storage). */
  pending: PendingClue | null;
  rejected: RejectedClue | null;
  /** Per-team join tokens behind the display's QR codes (null until the host asks). */
  joinTokens: Record<Team, string | null>;
  lastActivity: number;
  /** When the last screen disconnected (null while anyone is connected). */
  emptySince: number | null;
  /** The portal room's createdAt, so a reused room code never inherits an old game. */
  roomCreated: string;
  /** Creation time (ms) the 4 h cap counts from: the portal's createdAt, else first use. */
  openedAt: number;
  ended: boolean;
}
export interface Attachment { cid: string; host: boolean; rep?: Team | null; repId?: string | null }

export interface AssetFetcher { fetch(req: Request | string): Promise<Response> }
export interface RoomEnv {
  ASSETS: AssetFetcher;
  /** Portal base URL (https://play.thealexden.com); the room closes itself there. */
  ROOMS_API_BASE?: string;
  /** Worker secret sent as X-Room-Close to the portal's POST /api/rooms/<CODE>/close. */
  ROOM_CLOSE_SECRET?: string;
}
export type PortalFetch = (url: string, init: RequestInit) => Promise<Response>;

/** The subset of DurableObjectState this class uses (lets tests supply a fake). */
export interface RoomCtx {
  storage: {
    get<T>(key: string): Promise<T | undefined>;
    put<T>(key: string, value: T): Promise<void>;
    deleteAll(): Promise<void>;
    setAlarm(at: number): Promise<void>;
    deleteAlarm(): Promise<void>;
    getAlarm(): Promise<number | null>;
  };
  acceptWebSocket(ws: WebSocket, tags?: string[]): void;
  getWebSockets(tag?: string): WebSocket[];
  blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T>;
  setWebSocketAutoResponse?(pair: unknown): void;
}

const OPEN = 1;
const freshState = (code = ""): RoomState => ({
  v: 2, code, board: null, boardNo: 0, scores: { red: 0, blue: 0 },
  reps: { red: null, blue: null }, pending: null, rejected: null, joinTokens: { red: null, blue: null }, lastActivity: Date.now(),
  emptySince: null, roomCreated: "", openedAt: Date.now(), ended: false,
});

/** Load stored state; older (v1, seat-based) rooms keep their board and scores. */
function loadState(raw: (Partial<RoomState> & { v?: number }) | undefined): RoomState {
  if (!raw) return freshState();
  const s = freshState(raw.code ?? "");
  s.boardNo = raw.boardNo ?? 0;
  s.scores = raw.scores ?? s.scores;
  s.lastActivity = raw.lastActivity ?? s.lastActivity;
  s.ended = !!raw.ended; // only rooms stored by older versions
  s.emptySince = raw.emptySince ?? null;
  s.roomCreated = raw.roomCreated ?? "";
  s.openedAt = raw.openedAt ?? s.lastActivity;
  if (raw.reps) s.reps = raw.reps;
  if (raw.joinTokens) s.joinTokens = raw.joinTokens;
  s.pending = raw.pending ?? null;
  s.rejected = raw.rejected ?? null;
  if (raw.board) {
    const { pending: _p, ...board } = raw.board as Board & { pending?: unknown };
    s.board = board;
  }
  return s;
}

export function randomId(bytes = 9): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function hashToken(token: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
const isTeam = (t: unknown): t is Team => t === "red" || t === "blue";
const teamName = (t: Team) => (t === "red" ? "Red" : "Blue");
/** Identifies one turn; clue submissions carry it so a double Submit can't apply twice. */
export const turnId = (b: Board) => `${b.id}:${b.clues.length}`;

type Msg = Record<string, unknown> & { t?: unknown };

export const MIRROR_ERROR = "This screen is a read-only mirror. The host's screen and the team representatives control the game.";

export class Room {
  state: RoomState = freshState();
  private store: VectorStore | null = null;
  private deckMeta: DeckMeta | null = null;
  private dealing: Promise<void> | null = null;

  constructor(
    private ctx: RoomCtx,
    private env: RoomEnv,
    private portalFetch: PortalFetch = (url, init) => fetch(url, init),
  ) {
    ctx.blockConcurrencyWhile(async () => {
      this.state = loadState(await ctx.storage.get<RoomState>("state"));
    });
    // Keepalive pings are answered without waking the object.
    const Pair = (globalThis as { WebSocketRequestResponsePair?: new (a: string, b: string) => unknown }).WebSocketRequestResponsePair;
    if (Pair && ctx.setWebSocketAutoResponse) ctx.setWebSocketAutoResponse(new Pair("ping", "pong"));
  }

  // ---------- HTTP entry (called by the Worker after room lookup + session check) ----------
  async fetch(req: Request): Promise<Response> {
    const code = req.headers.get("x-room-code") ?? "";
    const created = req.headers.get("x-room-created") ?? "";
    if (created && created !== this.state.roomCreated) {
      // A different portal room under the same code: start clean.
      if (this.state.roomCreated || this.state.ended) {
        await this.ctx.storage.deleteAll();
        this.state = freshState(code);
      }
      this.state.roomCreated = created;
      const at = /^\d+$/.test(created) ? Number(created) : Date.parse(created);
      if (Number.isFinite(at) && at > 0) this.state.openedAt = at;
    }
    if (req.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return Response.json({ code: this.state.code || code, ended: this.state.ended, boardNo: this.state.boardNo });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.accept(server, { cid: randomId(), host: req.headers.get("x-room-host") === "1", rep: null, repId: null }, code);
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
    if (this.state.ended) return;
    // Screens show whether the host and the representatives are connected.
    if (att?.host || att?.repId) this.broadcast(ws);
    // Last screen gone: start the 15-minute idle timer (a reconnect cancels it).
    if (this.openSockets(ws).length === 0 && this.state.emptySince === null && this.state.code) {
      this.state.emptySince = Date.now();
      await this.save();
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  async alarm(): Promise<void> {
    if (this.state.ended) {
      await this.ctx.storage.deleteAll();
      return;
    }
    const now = Date.now();
    if (this.state.emptySince !== null) {
      if (this.openSockets().length > 0) this.state.emptySince = null; // someone is back
      else if (now >= this.state.emptySince + EMPTY_MS - 1000) return this.closeRoom("idle");
    }
    if (now >= this.state.openedAt + MAX_AGE_MS - 1000) return this.closeRoom("expired");
    await this.save();
  }

  // ---------- message dispatch ----------
  async handle(ws: WebSocket, att: Attachment, msg: Msg): Promise<void> {
    if (this.state.ended) {
      this.send(ws, { t: "ended" });
      return;
    }
    if (msg.t === "hello") return this.hello(ws, att, msg);
    if (msg.t === "end") {
      if (!att.host) throw new UserError(att.repId ? "Only the host can do that" : MIRROR_ERROR);
      return this.closeRoom("ended");
    }
    if (msg.t === "claim-rep") return this.claimRep(ws, att, msg);
    if (msg.t === "clue" && (att.host || att.repId)) return this.clue(ws, att, msg);
    if ((msg.t === "approve" || msg.t === "reject") && (att.host || att.repId)) return this.judge(ws, att, msg, msg.t === "approve");
    // Everything else is a host control.
    if (!att.host) throw new UserError(att.repId ? "Only the host can do that" : MIRROR_ERROR);
    switch (msg.t) {
      case "replace-rep": {
        if (!isTeam(msg.team)) throw new UserError("Unknown team");
        this.revokeRep(msg.team);
        this.state.joinTokens[msg.team] = randomId(6);
        return this.commit();
      }
      case "new-board": await this.deal(true); return this.commit();
      case "reset":
        this.state.scores = { red: 0, blue: 0 };
        await this.deal(true);
        return this.commit();
      default: throw new UserError("Unknown message");
    }
  }

  private async hello(ws: WebSocket, att: Attachment, msg: Msg): Promise<void> {
    // A representative phone presents the secret it was given when it scanned the QR code.
    const cred = msg.rep as { team?: unknown; id?: unknown; secret?: unknown } | undefined;
    let repChanged = false;
    if (cred && typeof cred === "object") {
      const team = cred.team;
      const rep = isTeam(team) ? this.state.reps[team] : null;
      if (isTeam(team) && rep && rep.id === cred.id && typeof cred.secret === "string" && (await hashToken(cred.secret)) === rep.secretHash) {
        att.rep = team;
        att.repId = rep.id;
        ws.serializeAttachment(att);
        repChanged = true;
      } else {
        this.send(ws, { t: "rep-revoked", team: isTeam(team) ? team : null });
      }
    }
    if (this.state.emptySince !== null) this.state.emptySince = null; // cancels the idle close
    // The host display asks for the QR join tokens simply by connecting.
    if (att.host) for (const t of TEAMS) if (!this.state.joinTokens[t]) this.state.joinTokens[t] = randomId(6);
    if (!this.state.board) {
      // The first screen to arrive deals the opening board (a mirror only triggers
      // this lazy initial deal; it can never re-deal).
      await this.deal(false);
      this.state.lastActivity = Date.now();
      await this.save();
    } else if (att.host) {
      this.state.lastActivity = Date.now();
      await this.save();
    }
    // A host or representative (re)connecting changes what the other screens show.
    if (att.host || repChanged) this.broadcast();
    else this.sendState(ws);
  }

  // ---------- representatives ----------
  private async claimRep(ws: WebSocket, att: Attachment, msg: Msg): Promise<void> {
    const team = msg.team;
    if (!isTeam(team)) throw new UserError("Unknown team");
    const token = this.state.joinTokens[team];
    if (!token || typeof msg.token !== "string" || msg.token !== token) {
      throw new UserError(`This ${teamName(team)} representative link is no longer valid. Scan the code on the host's screen again.`);
    }
    const current = this.state.reps[team];
    if (current && current.id !== att.repId) {
      throw new UserError(`${teamName(team)} already has a representative. The host can replace them.`);
    }
    if (att.repId && att.rep !== team) throw new UserError(`This phone is already the ${teamName(att.rep!)} representative`);
    const name = typeof msg.name === "string" ? msg.name.trim().replace(/\s+/g, " ").slice(0, MAX_NAME) : "";
    const secret = randomId(24);
    const rep: Rep = { id: current?.id ?? randomId(), name: name || current?.name || "", secretHash: await hashToken(secret), joinedAt: Date.now() };
    this.state.reps[team] = rep;
    att.rep = team;
    att.repId = rep.id;
    ws.serializeAttachment(att);
    this.send(ws, { t: "rep", team, id: rep.id, secret });
    return this.commit();
  }

  /** Remove a team's representative; their phone(s) drop back to a mirror. */
  private revokeRep(team: Team): void {
    const rep = this.state.reps[team];
    this.state.reps[team] = null;
    if (!rep) return;
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as Attachment | null;
      if (!att || att.repId !== rep.id) continue;
      att.rep = null;
      att.repId = null;
      ws.serializeAttachment(att);
      this.send(ws, { t: "rep-revoked", team });
    }
  }

  private repConnected(team: Team, except?: WebSocket): boolean {
    const rep = this.state.reps[team];
    return !!rep && this.openSockets(except).some((ws) => (ws.deserializeAttachment() as Attachment | null)?.repId === rep.id);
  }

  // ---------- game ----------
  private needBoard(): Board {
    if (!this.state.board) throw new UserError("No board yet");
    return this.state.board;
  }

  /**
   * A clue was submitted by the representative of the team whose turn it is, or by the
   * host while that team has no connected representative. It is checked (one known
   * word, not on the board, a valid number) and then waits for the other team's approval,
   * except when the host typed it and the other team has no connected representative.
   * `turn` makes a double Submit a no-op.
   */
  private async clue(ws: WebSocket, att: Attachment, msg: Msg): Promise<void> {
    const board = this.needBoard();
    if (typeof msg.turn !== "string") throw new UserError("Missing turn");
    if (msg.turn !== turnId(board)) return this.sendState(ws); // already applied (or stale)
    const team = board.turn;
    const isRep = !!att.repId && att.rep === team && this.state.reps[team]?.id === att.repId;
    if (!isRep) {
      if (att.repId && att.rep !== team) throw new UserError(`It's ${teamName(team)}'s turn. Waiting for ${teamName(team)}…`);
      if (!att.host) throw new UserError(MIRROR_ERROR);
      if (this.repConnected(team)) throw new UserError(`${teamName(team)}'s representative gives the clue on their phone`);
    }
    if (board.ended) throw new UserError("This board is over. Start a new game.");
    const word = normaliseWord(msg.word);
    if (!word) throw new UserError("Clues are a single word (letters only)");
    const num = Number(msg.num);
    const pending = this.state.pending;
    if (pending && pending.turn === msg.turn) {
      if (pending.word === word && pending.num === num) return this.sendState(ws); // double Submit
      throw new UserError(`“${pending.word}” is waiting for ${teamName(other(team))} to approve it`);
    }
    const rejected = this.state.rejected;
    if (rejected && rejected.turn === msg.turn && rejected.word === word) {
      throw new UserError(`${rejected.by === "host" ? "The host" : teamName(rejected.by)} rejected “${word}”. Send a different word.`);
    }
    const err = clueError(board, word, num);
    if (err) throw new UserError(err);
    const vec = await (await this.vectors()).get(word);
    if (!vec) throw new UserError("Couldn't find this word, please try a different one");
    const now = this.state.board;
    if (!now || turnId(now) !== msg.turn) return this.sendState(ws); // a concurrent Submit won
    if (now.ended) throw new UserError("The board changed, try again");
    if (this.state.pending?.turn === msg.turn) return this.sendState(ws); // a concurrent Submit is pending
    const clue: PendingClue = { team: now.turn, word, num, v: vecToBase64(vec), turn: msg.turn, at: Date.now() };
    // Nobody but the host to judge: the host's own clue is played at once.
    if (att.host && !this.repConnected(other(now.turn))) return this.play(clue);
    this.state.pending = clue;
    this.state.rejected = null;
    return this.commit();
  }

  /**
   * Approve or reject the pending clue: the other team's representative, or the host
   * (override, e.g. while that representative is offline). `turn` must match the pending
   * clue, so a stale or repeated tap does nothing.
   */
  private async judge(ws: WebSocket, att: Attachment, msg: Msg, approve: boolean): Promise<void> {
    const board = this.needBoard();
    const pending = this.state.pending;
    if (typeof msg.turn !== "string") throw new UserError("Missing turn");
    if (!pending || pending.turn !== msg.turn || turnId(board) !== msg.turn || board.ended) return this.sendState(ws); // stale
    const judgeTeam = other(pending.team);
    const isJudge = !!att.repId && att.rep === judgeTeam && this.state.reps[judgeTeam]?.id === att.repId;
    if (!isJudge && !att.host) {
      throw new UserError(att.repId ? `${teamName(judgeTeam)} approves ${teamName(pending.team)}'s clue` : MIRROR_ERROR);
    }
    if (approve) return this.play(pending);
    this.state.pending = null;
    this.state.rejected = { team: pending.team, word: pending.word, num: pending.num, by: isJudge ? judgeTeam : "host", turn: pending.turn, at: Date.now() };
    return this.commit();
  }

  /** The Machine guesses: reveal the closest cards and pass the turn. */
  private async play(clue: PendingClue): Promise<void> {
    const board = this.needBoard();
    const next = applyClue(board, { team: clue.team, word: clue.word, num: clue.num, v: clue.v });
    if (next.ended && next.winner) this.state.scores[next.winner]++;
    this.state.board = next;
    this.state.pending = null;
    this.state.rejected = null;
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
      this.state.pending = null;
      this.state.rejected = null;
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

  /**
   * Close the room for good: tell every screen, close it in the portal (frees the code;
   * 403/404/network errors mean "already closed" or "not deployed yet" and are ignored),
   * then wipe all storage. "ended" = the host's End room, "idle" = nobody connected for
   * 15 min, "expired" = 4 h after the room was created.
   */
  async closeRoom(reason: "ended" | "idle" | "expired"): Promise<void> {
    const code = this.state.code;
    for (const ws of this.ctx.getWebSockets()) {
      this.send(ws, { t: reason === "ended" ? "ended" : "expired" });
      try { ws.close(4002, reason === "ended" ? "room ended" : "room closed"); } catch { /* ignore */ }
    }
    if (code && this.env.ROOMS_API_BASE) {
      try {
        const res = await this.portalFetch(`${this.env.ROOMS_API_BASE.replace(/\/$/, "")}/api/rooms/${encodeURIComponent(code)}/close`, {
          method: "POST",
          headers: { "X-Room-Close": this.env.ROOM_CLOSE_SECRET ?? "", "Content-Type": "application/json" },
          body: JSON.stringify({ reason: reason === "ended" ? "ended" : "idle" }),
        });
        if (!res.ok && res.status !== 403 && res.status !== 404) console.warn("portal close", code, res.status);
      } catch (e) {
        console.warn("portal close failed", code, e);
      }
    }
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.deleteAlarm();
    // Kept in memory only: late messages on this instance are told the room ended.
    this.state = { ...freshState(code), ended: true };
  }

  // ---------- persistence + fan-out ----------
  private async commit(): Promise<void> {
    this.state.lastActivity = Date.now();
    await this.save();
    this.broadcast();
  }

  private async save(): Promise<void> {
    if (this.state.ended) return;
    await this.ctx.storage.put("state", this.state);
    const alarm = await this.ctx.storage.getAlarm();
    let due = this.state.openedAt + MAX_AGE_MS;
    if (this.state.emptySince !== null) due = Math.min(due, this.state.emptySince + EMPTY_MS);
    if (alarm !== due) await this.ctx.storage.setAlarm(due);
  }

  private openSockets(except?: WebSocket): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => ws !== except && (ws.readyState === undefined || ws.readyState === OPEN));
  }

  view(att: Attachment, except?: WebSocket) {
    const s = this.state;
    const b = s.board;
    const open = this.openSockets(except).map((ws) => ws.deserializeAttachment() as Attachment | null);
    const hostOnline = open.some((a) => a?.host);
    const reps = Object.fromEntries(TEAMS.map((t) => {
      const r = s.reps[t];
      return [t, r && { name: r.name, connected: open.some((a) => a?.repId === r.id) }];
    }));
    const you = { host: att.host, rep: att.repId && s.reps[att.rep!]?.id === att.repId ? att.rep! : null };
    return {
      t: "state",
      code: s.code,
      you,
      hostOnline,
      reps,
      // Only the host's screens get the QR join tokens.
      repLinks: att.host ? s.joinTokens : null,
      boardNo: s.boardNo,
      scores: s.scores,
      // The clue waiting for approval (without its vector) and the last rejection this turn.
      pending: s.pending && { team: s.pending.team, word: s.pending.word, num: s.pending.num, turn: s.pending.turn, at: s.pending.at },
      rejected: s.rejected,
      board: b && {
        id: b.id,
        cards: b.cards.map((c) => ({ w: c.w, d: c.d, type: c.type, revealed: c.revealed })),
        turn: b.turn,
        starting: b.starting,
        ended: b.ended,
        winner: b.winner,
        endingReason: b.endingReason,
        clues: b.clues,
        turnId: turnId(b),
      },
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
