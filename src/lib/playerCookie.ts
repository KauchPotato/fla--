import { randomUUID } from "crypto";

// Browser identity for the daily puzzle. Playing costs no account, so attempts
// are keyed to this id instead of a user. It is deliberately a cookie the
// browser cannot read from JS rather than localStorage: the budget lives on the
// server, and an unreadable cookie means a stray script cannot shuffle it.
//
// What this does NOT pretend to be: a security boundary. Clearing cookies or
// opening a private window mints a fresh id and a fresh budget, exactly like
// Wordle in private browsing. That trade is the point — ease of access over
// air-tight limits.
export const PLAYER_COOKIE = "fla_daily";

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface PlayerIdentity {
  playerId: string;
  /** Non-null only when the request had no usable id and this one must be set. */
  setCookie: string | null;
}

function readCookieValue(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const pair of header.split(";")) {
    const eq = pair.indexOf("=");
    if (eq < 0) continue;
    if (pair.slice(0, eq).trim() !== name) continue;
    const raw = pair.slice(eq + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}

function wantsSecure(event: any): boolean {
  const forwarded = event?.request?.headers?.get?.("x-forwarded-proto") ?? "";
  if (/https/i.test(forwarded)) return true;
  try {
    return new URL(event.request.url).protocol === "https:";
  } catch {
    return false;
  }
}

export function resolvePlayer(event: any): PlayerIdentity {
  const cookieHeader = event?.request?.headers?.get?.("cookie") ?? null;
  const existing = readCookieValue(cookieHeader, PLAYER_COOKIE);

  // Only ever trust a well-formed uuid: a client can pick its own id, but it
  // cannot make the value into something the query has to think about.
  if (existing && UUID_RE.test(existing)) {
    return { playerId: existing.toLowerCase(), setCookie: null };
  }

  const playerId = randomUUID();
  const attributes = [
    `${PLAYER_COOKIE}=${playerId}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${ONE_YEAR_SECONDS}`,
  ];
  if (wantsSecure(event)) attributes.push("Secure");

  return { playerId, setCookie: attributes.join("; ") };
}

/** Attaches a minted id to a response, in place. */
export function attachPlayerCookie<T extends Response>(response: T, identity: PlayerIdentity): T {
  if (identity.setCookie) response.headers.append("set-cookie", identity.setCookie);
  return response;
}
