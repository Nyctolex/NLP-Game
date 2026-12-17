// Worker entry: play.thealexden.com/codenames/*
//  - static client + precomputed data are served by Workers static assets (wrangler.jsonc)
//  - /codenames/api/* runs here first
import { getExpiredSub, getSession, isHost, lookupRoom, remoteKeys, ROOM_CODE, type Fetcher, type Room as PortalRoom } from "./auth";
import { normaliseWord, rankClosest, VectorStore, type Vec, type VecMeta } from "./vectors";
import { Room } from "./room";

export { Room };

export interface Env {
  ASSETS: Fetcher & { fetch(req: Request | string): Promise<Response> };
  ROOMS: DurableObjectNamespace;
  JWKS_URL: string;
  ROOMS_API_BASE: string;
  PORTAL_ORIGIN: string;
  /** Secret for the portal's POST /api/rooms/<CODE>/close (wrangler secret). */
  ROOM_CLOSE_SECRET?: string;
}

const json = (body: unknown, status = 200, headers: HeadersInit = {}) =>
  Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });

let vectorStore: VectorStore | null = null;
async function vectors(env: Env): Promise<VectorStore> {
  if (!vectorStore) {
    const r = await env.ASSETS.fetch(new Request("https://assets.local/codenames/data/vec/meta.json"));
    if (!r.ok) throw new Error("vector meta missing");
    const meta = (await r.json()) as VecMeta;
    vectorStore = new VectorStore(meta, async (p) => {
      const res = await env.ASSETS.fetch(new Request(`https://assets.local${p}`));
      return res.ok ? res.arrayBuffer() : null;
    });
  }
  return vectorStore;
}

/** Short-lived per-isolate cache of portal room lookups. */
const roomCache = new Map<string, { room: PortalRoom | null; at: number }>();
async function findRoom(code: string, env: Env): Promise<PortalRoom | null> {
  const hit = roomCache.get(code);
  // Short TTLs: rooms close (End room / idle) and codes can be reused.
  if (hit && Date.now() - hit.at < (hit.room ? 30_000 : 5_000)) return hit.room;
  const room = await lookupRoom(code, env.ROOMS_API_BASE, (u, i) => fetch(u, i));
  roomCache.set(code, { room, at: Date.now() });
  if (roomCache.size > 500) roomCache.delete(roomCache.keys().next().value!);
  return room;
}

export async function handleApi(req: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname.replace(/^\/codenames\/api/, "");

  if (path === "/health") return json({ ok: true });

  // Legacy-compatible association endpoint: {word, words, num} -> {closetWords}
  if (path === "/association" && req.method === "POST") {
    const body = (await req.json().catch(() => null)) as { word?: unknown; words?: unknown; num?: unknown } | null;
    const word = normaliseWord(body?.word);
    const words = Array.isArray(body?.words) ? body!.words.slice(0, 25) : [];
    const num = Math.min(Math.max(1, Number(body?.num) || 1), words.length);
    if (!word || !words.length) return json({ error: "word and words are required" }, 400);
    const store = await vectors(env);
    const clue = await store.get(word);
    if (!clue) return new Response("No similar words found", { status: 400 });
    // Shards are fetched in parallel (one small static asset per distinct shard).
    const found = await Promise.all(
      words.map(async (raw) => {
        const w = normaliseWord(raw);
        const vec = w ? await store.get(w) : null;
        return w && vec ? { word: w, vec } : null;
      }),
    );
    const cands = found.filter((c): c is { word: string; vec: Vec } => c !== null);
    return json({ closetWords: rankClosest(clue, cands, num) });
  }

  if (path === "/me") {
    const s = await getSession(req, remoteKeys(env.JWKS_URL));
    return json(s ? { signedIn: true, sub: s.sub, name: s.name ?? null, roles: s.roles } : { signedIn: false });
  }

  const m = path.match(/^\/rooms\/([A-Za-z0-9]+)(\/ws)?$/);
  if (m) {
    const code = m[1].toUpperCase();
    if (!ROOM_CODE.test(code)) return json({ error: "room not found" }, 404);
    let room: PortalRoom | null;
    try {
      room = await findRoom(code, env);
    } catch (e) {
      console.error("room lookup failed", e);
      return json({ error: "rooms service unavailable" }, 503);
    }
    if (!room) return json({ error: "room not found" }, 404);
    const session = await getSession(req, remoteKeys(env.JWKS_URL));
    const host = isHost(session, room);
    const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
    // Only these headers reach the Durable Object; clients cannot forge them.
    const headers = new Headers({ "x-room-code": code, "x-room-host": host ? "1" : "0", "x-room-created": String(room.createdAt ?? "") });
    if (m[2]) {
      if (req.headers.get("upgrade")?.toLowerCase() !== "websocket") return json({ error: "expected websocket" }, 426);
      const origin = req.headers.get("origin");
      if (origin && origin !== url.origin && origin !== env.PORTAL_ORIGIN) return json({ error: "bad origin" }, 403);
      headers.set("upgrade", "websocket");
      return stub.fetch(new Request(`https://room/${code}/ws`, { headers }));
    }
    const info = (await (await stub.fetch(new Request(`https://room/${code}`, { headers }))).json()) as { ended: boolean };
    // Signed-in non-hosts are unaffected; a host whose session expired is told to refresh it.
    const hostSessionExpired = !session && (await getExpiredSub(req, remoteKeys(env.JWKS_URL))) === room.hostSub;
    return json({ code, host, signedIn: !!session, hostSessionExpired, ended: info.ended });
  }

  return json({ error: "not found" }, 404);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/codenames/api/")) {
      try {
        return await handleApi(req, env, url);
      } catch (e) {
        console.error("api error", e);
        return json({ error: "internal error" }, 500);
      }
    }
    // Anything else under /codenames/ is a client route: serve the SPA shell.
    // (Assets' html_handling maps /codenames/ to dist/codenames/index.html.)
    const shell = await env.ASSETS.fetch(new Request(new URL("/codenames/", url), { headers: req.headers }));
    return new Response(shell.body, { status: shell.ok ? 200 : shell.status, headers: shell.headers });
  },
} satisfies ExportedHandler<Env>;
