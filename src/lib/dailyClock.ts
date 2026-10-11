// The single definition of "today" for the daily puzzle. Everything that
// decides which puzzle you get, when budgets reset and what the countdown
// shows goes through here, so the boundary is one testable function instead of
// scattered date arithmetic.
//
// Server-side only: it reads DAILY_TIMEZONE, and the client receives a
// resolved date plus a countdown rather than computing them.

const FALLBACK_TIMEZONE = "Africa/Johannesburg";

export function dailyTimezone(): string {
  return process.env.DAILY_TIMEZONE || FALLBACK_TIMEZONE;
}

function partsOf(instant: Date, timeZone: string) {
  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = new Map(format.formatToParts(instant).map((p) => [p.type, p.value]));
  return {
    year: Number(parts.get("year")),
    month: Number(parts.get("month")),
    day: Number(parts.get("day")),
  };
}

/** `YYYY-MM-DD` for this instant as the puzzle timezone counts it. */
export function todayPuzzleDate(instant: Date = new Date(), timeZone = dailyTimezone()): string {
  const { year, month, day } = partsOf(instant, timeZone);
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Date arithmetic on the `YYYY-MM-DD` keys, in UTC so DST cannot shift a day. */
export function shiftDate(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  // Noon UTC keeps the date stable across every offset the zone can take.
  const shifted = new Date(Date.UTC(year, month - 1, day));
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

/**
 * The instant the puzzle date advances. Bisected rather than assumed, because a
 * day is not always 86400 seconds once a zone has a DST transition — and
 * DAILY_TIMEZONE is configurable.
 */
export function rolloverInstant(instant: Date = new Date(), timeZone = dailyTimezone()): Date {
  const today = todayPuzzleDate(instant, timeZone);
  let high = new Date(instant.getTime() + 36 * 60 * 60 * 1000);
  let low = instant;

  // The boundary is inside this window: same day at `low`, next day at `high`.
  while (todayPuzzleDate(high, timeZone) === today) {
    low = high;
    high = new Date(high.getTime() + 36 * 60 * 60 * 1000);
  }

  // Calendar strings change on whole seconds, so bisecting to 1ms lands
  // exactly on the boundary instant.
  while (high.getTime() - low.getTime() > 1) {
    const middle = new Date(Math.floor((low.getTime() + high.getTime()) / 2));
    if (todayPuzzleDate(middle, timeZone) === today) low = middle;
    else high = middle;
  }
  return high;
}

export function secondsUntilRollover(
  instant: Date = new Date(),
  timeZone = dailyTimezone(),
): number {
  return Math.max(0, Math.ceil((rolloverInstant(instant, timeZone).getTime() - instant.getTime()) / 1000));
}
