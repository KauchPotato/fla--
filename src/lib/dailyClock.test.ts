import { describe, it, expect, afterEach } from "vitest";
import {
  dailyTimezone,
  rolloverInstant,
  secondsUntilRollover,
  shiftDate,
  todayPuzzleDate,
} from "./dailyClock";

const JHB = "Africa/Johannesburg"; // UTC+2 all year, no DST

afterEach(() => {
  delete process.env.DAILY_TIMEZONE;
});

describe("todayPuzzleDate", () => {
  it("formats as an ISO calendar date", () => {
    expect(todayPuzzleDate(new Date("2026-10-11T09:00:00Z"), JHB)).toBe("2026-10-11");
  });

  it("follows the puzzle zone, not the server clock", () => {
    // 23:30Z is already tomorrow in Johannesburg.
    expect(todayPuzzleDate(new Date("2026-10-11T23:30:00Z"), JHB)).toBe("2026-10-12");
    expect(todayPuzzleDate(new Date("2026-10-11T23:30:00Z"), "UTC")).toBe("2026-10-11");
  });

  it("handles a zone behind UTC too", () => {
    // 02:00Z is still the previous evening in New York (EDT, UTC-4).
    expect(todayPuzzleDate(new Date("2026-10-11T02:00:00Z"), "America/New_York")).toBe("2026-10-10");
  });

  it("pads single-digit months and days", () => {
    expect(todayPuzzleDate(new Date("2026-01-05T12:00:00Z"), "UTC")).toBe("2026-01-05");
  });

  it("takes DAILY_TIMEZONE, defaulting to Johannesburg", () => {
    expect(dailyTimezone()).toBe(JHB);
    process.env.DAILY_TIMEZONE = "UTC";
    expect(dailyTimezone()).toBe("UTC");
    expect(todayPuzzleDate(new Date("2026-10-11T23:30:00Z"))).toBe("2026-10-11");
  });
});

describe("shiftDate", () => {
  it("walks across month and year ends", () => {
    expect(shiftDate("2026-10-31", 1)).toBe("2026-11-01");
    expect(shiftDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDate("2026-01-01", -1)).toBe("2025-12-31");
  });

  it("respects leap days", () => {
    expect(shiftDate("2028-02-28", 1)).toBe("2028-02-29");
    expect(shiftDate("2026-02-28", 1)).toBe("2026-03-01");
  });

  it("shifts by whole days only", () => {
    expect(shiftDate("2026-10-11", 0)).toBe("2026-10-11");
    expect(shiftDate("2026-10-11", 7)).toBe("2026-10-18");
  });
});

describe("rolloverInstant / secondsUntilRollover", () => {
  it("counts down to local midnight in the puzzle zone", () => {
    // 00:00Z is 02:00 in Johannesburg, so 22 hours of puzzle day remain.
    expect(secondsUntilRollover(new Date("2026-10-12T00:00:00Z"), JHB)).toBe(22 * 3600);
    expect(secondsUntilRollover(new Date("2026-10-11T02:00:00Z"), "America/New_York")).toBe(2 * 3600);
  });

  it("lands exactly on the day boundary", () => {
    const now = new Date("2026-10-12T00:00:00Z");
    const rollover = rolloverInstant(now, JHB);
    expect(rollover.getTime()).toBeGreaterThan(now.getTime());
    expect(todayPuzzleDate(rollover, JHB)).toBe("2026-10-13");
    expect(todayPuzzleDate(new Date(rollover.getTime() - 1500), JHB)).toBe("2026-10-12");
  });

  it("is never negative just after midnight", () => {
    // 22:05Z is 00:05 the next day in Johannesburg.
    expect(secondsUntilRollover(new Date("2026-10-12T22:05:00Z"), JHB)).toBeLessThan(24 * 3600);
    expect(secondsUntilRollover(new Date("2026-10-12T22:05:00Z"), JHB)).toBeGreaterThan(23 * 3600);
  });
});
