import { describe, it, expect } from "vitest";
import { clampTaskProgress, resolveTaskTransition } from "../taskLifecycle";

describe("clampTaskProgress", () => {
  it("clamps and rounds numeric values between 0 and 100", () => {
    expect(clampTaskProgress(-10)).toBe(0);
    expect(clampTaskProgress(0)).toBe(0);
    expect(clampTaskProgress(42.6)).toBe(43);
    expect(clampTaskProgress("75")).toBe(75);
    expect(clampTaskProgress(150)).toBe(100);
  });

  it("returns null for invalid inputs", () => {
    expect(clampTaskProgress(null)).toBeNull();
    expect(clampTaskProgress(undefined)).toBeNull();
    expect(clampTaskProgress("abc")).toBeNull();
    expect(clampTaskProgress(Number.NaN)).toBeNull();
  });
});

describe("resolveTaskTransition", () => {
  const now = "2026-12-07T08:00:00.000Z";

  it("sets progress to 10 when starting a pending task at 0%", () => {
    const next = resolveTaskTransition(
      { status: "pending", progress: 0, completed_at: null, blocked_reason: null },
      { status: "in_progress" },
      now
    );
    expect(next).toEqual({
      status: "in_progress",
      progress: 10,
      completed_at: null,
      blocked_reason: null,
    });
  });

  it("auto-completes when progress reaches 100%", () => {
    const next = resolveTaskTransition(
      { status: "in_progress", progress: 60, completed_at: null, blocked_reason: null },
      { progress: 100 },
      now
    );
    expect(next).toEqual({
      status: "completed",
      progress: 100,
      completed_at: now,
      blocked_reason: null,
    });
  });

  it("auto-transitions pending to in_progress when setting 50%", () => {
    const next = resolveTaskTransition(
      { status: "pending", progress: 0, completed_at: null, blocked_reason: null },
      { progress: 50 },
      now
    );
    expect(next).toEqual({
      status: "in_progress",
      progress: 50,
      completed_at: null,
      blocked_reason: null,
    });
  });

  it("preserves blocked status and blocker reason while allowing progress updates", () => {
    const next = resolveTaskTransition(
      {
        status: "blocked",
        progress: 40,
        completed_at: null,
        blocked_reason: "Waiting on vendor",
      },
      { progress: 60 },
      now
    );
    expect(next).toEqual({
      status: "blocked",
      progress: 60,
      completed_at: null,
      blocked_reason: "Waiting on vendor",
    });
  });

  it("clears blocked_reason and sets progress 100 on completion", () => {
    const next = resolveTaskTransition(
      {
        status: "blocked",
        progress: 40,
        completed_at: null,
        blocked_reason: "Waiting on vendor",
      },
      { status: "completed" },
      now
    );
    expect(next).toEqual({
      status: "completed",
      progress: 100,
      completed_at: now,
      blocked_reason: null,
    });
  });

  it("reopens a completed task back to pending at 0%", () => {
    const next = resolveTaskTransition(
      {
        status: "completed",
        progress: 100,
        completed_at: now,
        blocked_reason: null,
      },
      { status: "pending" },
      now
    );
    expect(next).toEqual({
      status: "pending",
      progress: 0,
      completed_at: null,
      blocked_reason: null,
    });
  });
});
