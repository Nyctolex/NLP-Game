// Local stand-in for the portal (play.thealexden.com) while developing:
//   GET  /auth/jwks.json           public key of a throwaway Ed25519 key
//   GET  /api/rooms/:code          rooms registry (ABCD exists, host sub "host-sub")
//   DELETE /api/rooms/:code        closes a room (host session only)
//   POST /api/rooms/:code/close    closes a room (the game Worker; X-Room-Close secret)
//   POST /api/rooms                creates a codenames room for the session's sub
//   GET  /mock/login?sub=..&name=.. sets alexden_session (cookies ignore ports, so it
//                                  is sent to wrangler dev on 127.0.0.1:18787 as well)
//   GET  /mock/token?sub=..        prints a session JWT (for scripted clients)
// Usage: node scripts/mock-portal.mjs  then  npx wrangler dev --env local
import { createServer } from "node:http";
import { exportJWK, generateKeyPair, jwtVerify, SignJWT, createLocalJWKSet } from "jose";

const PORT = Number(process.env.PORT || 18788);
const { privateKey, publicKey } = await generateKeyPair("Ed25519", { extractable: true });
const jwk = { ...(await exportJWK(publicKey)), kid: "mock-1", alg: "EdDSA", use: "sig" };
const jwks = createLocalJWKSet({ keys: [jwk] });
const rooms = new Map([["ABCD", { code: "ABCD", game: "codenames", hostSub: "host-sub", createdAt: Date.now() }]]);

const token = (sub, name = sub, roles = ["host"]) =>
  new SignJWT({ email: `${sub}@example.com`, name, roles })
    .setProtectedHeader({ alg: "EdDSA", kid: jwk.kid, typ: "JWT" })
    .setIssuer("https://play.thealexden.com")
    .setAudience("play")
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(privateKey);

const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(JSON.stringify(body));
};

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname === "/auth/jwks.json") return send(res, 200, { keys: [jwk] });
  const m = url.pathname.match(/^\/api\/rooms\/([A-Z0-9]+)$/);
  if (m && req.method === "GET") return rooms.has(m[1]) ? send(res, 200, rooms.get(m[1])) : send(res, 404, { error: "not found" });
  const close = url.pathname.match(/^\/api\/rooms\/([A-Z0-9]+)\/close$/);
  if (close && req.method === "POST") {
    if (req.headers["x-room-close"] !== (process.env.ROOM_CLOSE_SECRET || "local-room-close")) return send(res, 403, { error: "forbidden" });
    console.log("room closed", close[1]);
    rooms.delete(close[1]);
    res.writeHead(204);
    return res.end();
  }
  if (m && req.method === "DELETE") {
    const cookie = /alexden_session=([^;]+)/.exec(req.headers.cookie || "")?.[1];
    try {
      const { payload } = await jwtVerify(cookie || "", jwks, { issuer: "https://play.thealexden.com", audience: "play" });
      if (rooms.get(m[1])?.hostSub !== payload.sub) return send(res, 403, { error: "only the room's host can close it" });
      rooms.delete(m[1]);
      return send(res, 200, { ok: true });
    } catch {
      return send(res, 401, { error: "sign in first" });
    }
  }
  if (url.pathname === "/api/rooms" && req.method === "POST") {
    const cookie = /alexden_session=([^;]+)/.exec(req.headers.cookie || "")?.[1];
    try {
      const { payload } = await jwtVerify(cookie || "", jwks, { issuer: "https://play.thealexden.com", audience: "play" });
      const code = Math.random().toString(36).slice(2, 6).toUpperCase().replace(/[^A-Z]/g, "X");
      rooms.set(code, { code, game: "codenames", hostSub: payload.sub, createdAt: Date.now() });
      return send(res, 201, rooms.get(code));
    } catch {
      return send(res, 401, { error: "sign in" });
    }
  }
  if (url.pathname === "/mock/token") return send(res, 200, { token: await token(url.searchParams.get("sub") || "host-sub") });
  if (url.pathname === "/mock/login") {
    const t = await token(url.searchParams.get("sub") || "host-sub", url.searchParams.get("name") || "Host");
    return send(res, 200, { ok: true }, { "set-cookie": `alexden_session=${t}; Path=/; HttpOnly; SameSite=Lax` });
  }
  send(res, 404, { error: "not found" });
}).listen(PORT, "127.0.0.1", () => console.log(`mock portal on http://127.0.0.1:${PORT}`));
