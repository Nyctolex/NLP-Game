import { describe, expect, it } from "vitest";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { getSession, isHost, lookupRoom, readCookie } from "../src/auth";

async function keys() {
  const { privateKey, publicKey } = await generateKeyPair("Ed25519", { extractable: true });
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "EdDSA", use: "sig" };
  return { privateKey, jwks: createLocalJWKSet({ keys: [jwk] }) };
}
const sign = (key: CryptoKey, claims: Record<string, unknown>, opts: { iss?: string; aud?: string; exp?: string; kid?: string } = {}) =>
  new SignJWT(claims)
    .setProtectedHeader({ alg: "EdDSA", kid: opts.kid ?? "k1", typ: "JWT" })
    .setIssuer(opts.iss ?? "https://play.thealexden.com")
    .setAudience(opts.aud ?? "play")
    .setSubject("user-1")
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? "1h")
    .sign(key);
const req = (cookie?: string) => new Request("https://play.thealexden.com/codenames/api/me", { headers: cookie ? { cookie } : {} });

describe("session + host check", () => {
  it("parses the alexden_session cookie", () => {
    expect(readCookie("a=1; alexden_session=tok.en.x; b=2", "alexden_session")).toBe("tok.en.x");
    expect(readCookie("a=1", "alexden_session")).toBeNull();
  });

  it("verifies a portal JWT signed with a local Ed25519 key and checks host", async () => {
    const { privateKey, jwks } = await keys();
    const tok = await sign(privateKey, { email: "a@b.c", name: "Alex", roles: ["host"] });
    const s = await getSession(req(`alexden_session=${tok}`), jwks);
    expect(s).toMatchObject({ sub: "user-1", name: "Alex", roles: ["host"] });
    const room = { code: "ABCD", game: "codenames", hostSub: "user-1" };
    expect(isHost(s, room)).toBe(true);
    expect(isHost(s, { ...room, hostSub: "someone-else" })).toBe(false);
    expect(isHost(null, room)).toBe(false);
  });

  it("rejects wrong audience/issuer, expired, foreign keys and missing cookies", async () => {
    const { privateKey, jwks } = await keys();
    const other = await keys();
    for (const tok of [
      await sign(privateKey, {}, { aud: "other" }),
      await sign(privateKey, {}, { iss: "https://evil.example" }),
      await sign(privateKey, {}, { exp: "-1m" }),
      await sign(other.privateKey, {}),
    ]) {
      expect(await getSession(req(`alexden_session=${tok}`), jwks)).toBeNull();
    }
    expect(await getSession(req(), jwks)).toBeNull();
    expect(await getSession(req("alexden_session=garbage"), jwks)).toBeNull();
  });
});

describe("room lookup", () => {
  const portal = (status: number, body?: unknown) => {
    const seen: string[] = [];
    const f = async (u: string) => {
      seen.push(u);
      return new Response(body === undefined ? "" : JSON.stringify(body), { status });
    };
    return { f, seen };
  };

  it("returns the room for codenames rooms", async () => {
    const { f, seen } = portal(200, { code: "ABCD", game: "codenames", hostSub: "u1", createdAt: 1 });
    expect(await lookupRoom("ABCD", "https://play.thealexden.com/", f)).toMatchObject({ hostSub: "u1" });
    expect(seen).toEqual(["https://play.thealexden.com/api/rooms/ABCD"]);
  });

  it("treats 404, other games and bad codes as not found", async () => {
    expect(await lookupRoom("ABCD", "https://p", portal(404).f)).toBeNull();
    expect(await lookupRoom("ABCD", "https://p", portal(200, { code: "ABCD", game: "trivia", hostSub: "u" }).f)).toBeNull();
    const p = portal(200, {});
    expect(await lookupRoom("../x", "https://p", p.f)).toBeNull();
    expect(p.seen).toEqual([]);
  });

  it("throws on portal errors so the caller can report an outage", async () => {
    await expect(lookupRoom("ABCD", "https://p", portal(500).f)).rejects.toThrow();
  });
});

describe("expired host session", () => {
  it("reports the sub of a validly signed but expired cookie only", async () => {
    const { getExpiredSub } = await import("../src/auth");
    const { privateKey, jwks } = await keys();
    const other = await keys();
    const expired = await sign(privateKey, {}, { exp: "-5m" });
    expect(await getExpiredSub(req(`alexden_session=${expired}`), jwks)).toBe("user-1");
    const live = await sign(privateKey, {});
    expect(await getExpiredSub(req(`alexden_session=${live}`), jwks)).toBeNull();
    const forged = await sign(other.privateKey, {}, { exp: "-5m" });
    expect(await getExpiredSub(req(`alexden_session=${forged}`), jwks)).toBeNull();
    expect(await getExpiredSub(req(), jwks)).toBeNull();
  });
});
