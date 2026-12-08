import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  sql: vi.fn(),
}));

import { generateResetToken, isResetStatusUsable } from "../passwordReset";

describe("passwordReset helpers", () => {
  it("generates a 64-character hex reset token", () => {
    const t1 = generateResetToken();
    const t2 = generateResetToken();
    expect(t1).toMatch(/^[0-9a-f]{64}$/);
    expect(t2).toMatch(/^[0-9a-f]{64}$/);
    expect(t1).not.toBe(t2);
  });

  it("allows self-service token verification only when admin-approved", () => {
    expect(isResetStatusUsable("approved")).toBe(true);
    expect(isResetStatusUsable("pending")).toBe(false);
    expect(isResetStatusUsable("rejected")).toBe(false);
    expect(isResetStatusUsable("fulfilled")).toBe(false);
    expect(isResetStatusUsable("expired")).toBe(false);
  });

  it("allows direct admin fulfillment for both pending and approved requests", () => {
    expect(isResetStatusUsable("pending", { allowPending: true })).toBe(true);
    expect(isResetStatusUsable("approved", { allowPending: true })).toBe(true);
    expect(isResetStatusUsable("rejected", { allowPending: true })).toBe(false);
    expect(isResetStatusUsable("fulfilled", { allowPending: true })).toBe(false);
    expect(isResetStatusUsable("expired", { allowPending: true })).toBe(false);
  });
});
