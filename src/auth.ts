// Portal session (alexden_session cookie: EdDSA JWT, verified against the portal JWKS)
// and room lookup against the portal rooms API.
import { createRemoteJWKSet, decodeJwt, jwtVerify, type JWTVerifyGetKey } from "jose";

export const ISSUER = "https://play.thealexden.com";
export const AUDIENCE = "play";
export const COOKIE = "alexden_session";

export interface Session { sub: string; email?: string; name?: string; roles: string[] }
export interface Room { code: string; game: string; hostSub: string; createdAt?: string | number }

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

const jwksCache = new Map<string, JWTVerifyGetKey>();
export function remoteKeys(url: string): JWTVerifyGetKey {
  let k = jwksCache.get(url);
  if (!k) {
    k = createRemoteJWKSet(new URL(url), { cooldownDuration: 30_000, cacheMaxAge: 600_000 });
    jwksCache.set(url, k);
  }
  return k;
}

/** Verified session from the request cookie, or null (missing/invalid/expired). */
export async function getSession(req: Request, keys: JWTVerifyGetKey): Promise<Session | null> {
  const token = readCookie(req.headers.get("cookie"), COOKIE);
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ["EdDSA", "Ed25519"],
    });
    if (typeof payload.sub !== "string" || !payload.sub) return null;
    const roles = Array.isArray(payload.roles) ? payload.roles.filter((r): r is string => typeof r === "string") : [];
    return {
      sub: payload.sub,
      email: typeof payload.email === "string" ? payload.email : undefined,
      name: typeof payload.name === "string" ? payload.name : undefined,
      roles,
    };
  } catch {
    return null;
  }
}

/**
 * Sub of a cookie whose signature is valid but which has expired (null otherwise).
 * Lets a room page send an expired host to /auth/refresh instead of silently demoting them.
 */
export async function getExpiredSub(req: Request, keys: JWTVerifyGetKey): Promise<string | null> {
  const token = readCookie(req.headers.get("cookie"), COOKIE);
  if (!token) return null;
  try {
    const { exp } = decodeJwt(token);
    if (typeof exp !== "number" || exp * 1000 > Date.now()) return null;
    const { payload } = await jwtVerify(token, keys, {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ["EdDSA", "Ed25519"],
      currentDate: new Date((exp - 1) * 1000), // check the signature as of just before expiry
    });
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

export const isHost = (session: Session | null, room: Room): boolean => !!session && session.sub === room.hostSub;

export const ROOM_CODE = /^[A-Z0-9]{4,8}$/;

export type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

/** Look up a portal room. null = not found / wrong game; throws on portal outage. */
export async function lookupRoom(code: string, apiBase: string, fetcher: Fetcher = fetch): Promise<Room | null> {
  if (!ROOM_CODE.test(code)) return null;
  const res = await fetcher(`${apiBase.replace(/\/$/, "")}/api/rooms/${encodeURIComponent(code)}`, {
    headers: { accept: "application/json" },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`rooms API ${res.status}`);
  const room = (await res.json()) as Partial<Room>;
  if (room.game !== "codenames" || room.code !== code || typeof room.hostSub !== "string") return null;
  return room as Room;
}
