// In-memory stand-ins for DurableObjectState + hibernatable WebSockets.
import { Room, type Attachment, type RoomCtx } from "../src/room";
import { fakeAssets } from "./fixture";

export class FakeSocket {
  readyState = 1;
  sent: any[] = [];
  closed: { code?: number; reason?: string } | null = null;
  private att: unknown = null;
  constructor(private ctx: FakeCtx) {}
  send(s: string) {
    if (this.readyState !== 1) throw new Error("closed");
    this.sent.push(s === "pong" ? s : JSON.parse(s));
  }
  close(code?: number, reason?: string) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.closed = { code, reason };
    this.ctx.sockets = this.ctx.sockets.filter((s) => s !== this);
  }
  serializeAttachment(a: unknown) { this.att = structuredClone(a); }
  deserializeAttachment() { return structuredClone(this.att); }
  last(t?: string) {
    const msgs = t ? this.sent.filter((m) => m.t === t) : this.sent;
    return msgs[msgs.length - 1];
  }
  clear() { this.sent = []; }
}

export class FakeCtx implements RoomCtx {
  data = new Map<string, unknown>();
  alarm: number | null = null;
  sockets: FakeSocket[] = [];
  storage = {
    get: async <T>(k: string) => structuredClone(this.data.get(k)) as T | undefined,
    put: async <T>(k: string, v: T) => void this.data.set(k, structuredClone(v)),
    deleteAll: async () => { this.data.clear(); this.alarm = null; },
    setAlarm: async (at: number) => void (this.alarm = at),
    deleteAlarm: async () => void (this.alarm = null),
    getAlarm: async () => this.alarm,
  };
  acceptWebSocket(ws: WebSocket) { this.sockets.push(ws as unknown as FakeSocket); }
  getWebSockets() { return [...this.sockets] as unknown as WebSocket[]; }
  async blockConcurrencyWhile<T>(fn: () => Promise<T>) { return fn(); }
}

/** Records the room's calls to the portal's close endpoint; `status` (or a throw) is configurable. */
export function fakePortal(status: number | "throw" = 204) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (status === "throw") throw new Error("network down");
    return new Response(null, { status });
  };
  return { calls, fetch };
}

export async function makeRoom(ctx = new FakeCtx(), assets = fakeAssets(), portal = fakePortal()) {
  const room = new Room(ctx, { ASSETS: assets, ROOMS_API_BASE: "https://portal.test", ROOM_CLOSE_SECRET: "s3cret" }, portal.fetch);
  await new Promise((r) => setTimeout(r, 0)); // let the constructor's storage load finish
  return { room, ctx, assets, portal };
}

/** Simulates a new browser connection (what Room.fetch does after the Worker's checks). */
export function connect(room: Room, ctx: FakeCtx, opts: { host?: boolean } = {}) {
  const ws = new FakeSocket(ctx);
  const att: Attachment = { cid: Math.random().toString(36).slice(2), host: !!opts.host };
  room.accept(ws as unknown as WebSocket, att, "ABCD");
  const send = (msg: object) => room.webSocketMessage(ws as unknown as WebSocket, JSON.stringify(msg));
  return { ws, send };
}

/** Browser drops (phone sleep / refresh): the runtime closes the socket and calls webSocketClose. */
export async function drop(room: Room, ws: FakeSocket) {
  ws.readyState = 3;
  (ws as any).ctx.sockets = (ws as any).ctx.sockets.filter((s: FakeSocket) => s !== ws);
  await room.webSocketClose(ws as unknown as WebSocket);
}
