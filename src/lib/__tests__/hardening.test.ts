import { describe, it, expect, vi, beforeEach } from "vitest";

const sqlMock = vi.fn();

vi.mock("../db", () => ({
  sql: (...args: unknown[]) => sqlMock(...args),
}));

vi.mock("@/lib/db", () => ({
  sql: (...args: unknown[]) => sqlMock(...args),
}));

import { issueWarningForMissedReport } from "../warnings";
import { rateLimitDb } from "../rateLimit";

describe("hardening workflows", () => {
  beforeEach(() => {
    sqlMock.mockReset();
  });

  it("skips automatic warnings when employee has approved leave covering the period", async () => {
    sqlMock.mockResolvedValueOnce([
      {
        id: "user-1",
        full_name: "Abebe Tadesse",
        email: "abebe@yetaf-holding.com",
        department: "Operations",
        excused_from: "2026-12-01",
        excused_until: "2026-12-10",
      },
    ]);

    const outcome = await issueWarningForMissedReport({
      userId: "user-1",
      reportType: "weekly",
      periodStart: "2026-12-01",
      periodEnd: "2026-12-07",
      periodLabel: "Dec 1 – Dec 7",
      triggerSource: "auto",
    });

    expect(outcome.issued).toBe(false);
    expect(outcome.skippedReason).toBe("excused_leave");
  });

  it("falls back to in-memory rateLimit if DB rate limit query fails", async () => {
    sqlMock.mockRejectedValue(new Error("connection error"));

    const req = new Request("https://example.com/api/auth/login", {
      headers: { "x-forwarded-for": "203.0.113.55" },
    });

    const first = await rateLimitDb(req, { max: 2, windowMs: 60_000, scope: "test-db" });
    const second = await rateLimitDb(req, { max: 2, windowMs: 60_000, scope: "test-db" });
    const third = await rateLimitDb(req, { max: 2, windowMs: 60_000, scope: "test-db" });

    expect(first.success).toBe(true);
    expect(second.success).toBe(true);
    expect(third.success).toBe(false);
  });

  it("tracks rate limits via Postgres rate_limit_entries when DB succeeds", async () => {
    const resetAt = new Date(Date.now() + 60_000).toISOString();
    sqlMock.mockResolvedValueOnce([{ count: 1, reset_at: resetAt }]);

    const req = new Request("https://example.com/api/auth/login", {
      headers: { "x-forwarded-for": "198.51.100.12" },
    });
    const res = await rateLimitDb(req, { max: 5, windowMs: 60_000, scope: "db-ok" });

    expect(res.success).toBe(true);
    expect(res.remaining).toBe(4);
  });
});
