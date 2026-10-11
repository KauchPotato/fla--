import { describe, it, expect } from "vitest";
import { PLAYER_COOKIE, attachPlayerCookie, resolvePlayer } from "./playerCookie";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function eventFor(cookieHeader: string | null, url = "http://localhost:3000/api/daily/today") {
  const headers = new Headers();
  if (cookieHeader) headers.set("cookie", cookieHeader);
  return { request: { url, headers } };
}

describe("resolvePlayer", () => {
  it("mints an id when the browser has none", () => {
    const identity = resolvePlayer(eventFor(null));
    expect(identity.playerId).toMatch(UUID_RE);
    expect(identity.setCookie).toContain(`${PLAYER_COOKIE}=${identity.playerId}`);
    expect(identity.setCookie).toContain("HttpOnly");
    expect(identity.setCookie).toContain("SameSite=Lax");
    expect(identity.setCookie).toContain("Path=/");
    expect(identity.setCookie).toContain("Max-Age=31536000");
  });

  it("reuses a well-formed id without re-setting it", () => {
    const id = "0f1e2d3c-4b5a-4978-9abc-def012345678";
    const identity = resolvePlayer(eventFor(`${PLAYER_COOKIE}=${id}`));
    expect(identity.playerId).toBe(id);
    expect(identity.setCookie).toBeNull();
  });

  it("finds its own cookie among others", () => {
    const id = "0f1e2d3c-4b5a-4978-9abc-def012345678";
    const identity = resolvePlayer(eventFor(`theme=dark; ${PLAYER_COOKIE}=${id}; sd=1`));
    expect(identity.playerId).toBe(id);
  });

  it("normalises case so one browser is one player", () => {
    const identity = resolvePlayer(
      eventFor(`${PLAYER_COOKIE}=0F1E2D3C-4B5A-4978-9ABC-DEF012345678`),
    );
    expect(identity.playerId).toBe("0f1e2d3c-4b5a-4978-9abc-def012345678");
  });

  it.each([
    ["a forged non-uuid", "fla-admin"],
    ["an injection-shaped value", "0f1e2d3c']; DROP TABLE daily_attempts; --"],
    ["an oversized blob", "a".repeat(4000)],
    ["a near-miss uuid", "0f1e2d3c-4b5a-4978-9abc-def01234567"],
  ])("rejects %s and mints a fresh id", (_label, value) => {
    const identity = resolvePlayer(eventFor(`${PLAYER_COOKIE}=${encodeURIComponent(value)}`));
    expect(identity.playerId).toMatch(UUID_RE);
    expect(identity.playerId).not.toBe(value);
    expect(identity.setCookie).not.toBeNull();
  });

  it("flags the cookie Secure only over https", () => {
    const secure = resolvePlayer(eventFor(null, "https://fla.example/api/daily/today"));
    expect(secure.setCookie).toContain("Secure");

    const forwarded = resolvePlayer({
      request: {
        url: "http://internal/api/daily/today",
        headers: new Headers({ "x-forwarded-proto": "https" }),
      },
    });
    expect(forwarded.setCookie).toContain("Secure");

    expect(resolvePlayer(eventFor(null)).setCookie).not.toContain("Secure");
  });
});

describe("attachPlayerCookie", () => {
  it("appends the minted cookie to the response", () => {
    const identity = resolvePlayer(eventFor(null));
    const response = attachPlayerCookie(Response.json({ ok: true }), identity);
    expect(response.headers.get("set-cookie")).toContain(`${PLAYER_COOKIE}=`);
  });

  it("leaves an existing id alone", () => {
    const id = "0f1e2d3c-4b5a-4978-9abc-def012345678";
    const identity = resolvePlayer(eventFor(`${PLAYER_COOKIE}=${id}`));
    const response = attachPlayerCookie(Response.json({ ok: true }), identity);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("does not clobber other response headers", () => {
    const identity = resolvePlayer(eventFor(null));
    const response = attachPlayerCookie(
      new Response(null, { status: 204, headers: { "x-marker": "keep" } }),
      identity,
    );
    expect(response.headers.get("x-marker")).toBe("keep");
    expect(response.status).toBe(204);
  });
});
