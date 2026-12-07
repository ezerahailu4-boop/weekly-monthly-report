import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  sql: vi.fn(),
}));

import {
  GRACE_PERIOD_HOURS,
  computeGraceExpiry,
  isGraceWindowActive,
  formatGraceRemaining,
} from "../lateGrace";

describe("lateGrace helpers", () => {
  it("uses a 48-hour grace period", () => {
    expect(GRACE_PERIOD_HOURS).toBe(48);
  });

  it("computes grace expiry 48 hours after acknowledgedAtIso by default", () => {
    const ack = "2026-12-01T08:00:00.000Z";
    const expiry = computeGraceExpiry(ack);
    expect(expiry).toBe("2026-12-03T08:00:00.000Z");
  });

  it("supports custom graceHours in computeGraceExpiry", () => {
    const ack = "2026-12-01T08:00:00.000Z";
    expect(computeGraceExpiry(ack, 24)).toBe("2026-12-02T08:00:00.000Z");
  });

  it("returns true from isGraceWindowActive only for unconsumed acknowledged warnings before expiry", () => {
    const ack = "2026-12-01T08:00:00.000Z";
    const expires = "2026-12-03T08:00:00.000Z";
    const duringWindowMs = new Date("2026-12-02T08:00:00.000Z").getTime();
    const afterWindowMs = new Date("2026-12-03T08:00:00.001Z").getTime();

    expect(
      isGraceWindowActive(
        {
          status: "acknowledged",
          acknowledged_at: ack,
          grace_expires_at: expires,
          grace_consumed_at: null,
        },
        duringWindowMs
      )
    ).toBe(true);

    // Expired
    expect(
      isGraceWindowActive(
        {
          status: "acknowledged",
          acknowledged_at: ack,
          grace_expires_at: expires,
          grace_consumed_at: null,
        },
        afterWindowMs
      )
    ).toBe(false);

    // Already consumed
    expect(
      isGraceWindowActive(
        {
          status: "acknowledged",
          acknowledged_at: ack,
          grace_expires_at: expires,
          grace_consumed_at: "2026-12-02T07:00:00.000Z",
        },
        duringWindowMs
      )
    ).toBe(false);

    // Non-acknowledged status
    expect(
      isGraceWindowActive(
        {
          status: "sent",
          acknowledged_at: ack,
          grace_expires_at: expires,
          grace_consumed_at: null,
        },
        duringWindowMs
      )
    ).toBe(false);

    // Revoked status
    expect(
      isGraceWindowActive(
        {
          status: "revoked",
          acknowledged_at: ack,
          grace_expires_at: expires,
          grace_consumed_at: null,
        },
        duringWindowMs
      )
    ).toBe(false);

    // Missing grace_expires_at
    expect(
      isGraceWindowActive(
        {
          status: "acknowledged",
          acknowledged_at: ack,
          grace_expires_at: null,
          grace_consumed_at: null,
        },
        duringWindowMs
      )
    ).toBe(false);
  });

  it("formats remaining grace time accurately", () => {
    const expires = "2026-12-03T08:00:00.000Z";
    const exactOneDayHalf = new Date("2026-12-02T07:30:00.000Z").getTime();
    expect(formatGraceRemaining(expires, exactOneDayHalf)).toBe("1d remaining");

    const tenHoursHalf = new Date("2026-12-02T21:30:00.000Z").getTime();
    expect(formatGraceRemaining(expires, tenHoursHalf)).toBe("10h 30m remaining");

    const underOneHour = new Date("2026-12-03T07:45:00.000Z").getTime();
    expect(formatGraceRemaining(expires, underOneHour)).toBe("15m remaining");

    const expired = new Date("2026-12-03T08:00:00.000Z").getTime();
    expect(formatGraceRemaining(expires, expired)).toBe("Expired");
  });
});
