import { NextResponse } from "next/server";
import { createPasswordResetRequest } from "@/lib/passwordReset";
import { rateLimitDb } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const limit = await rateLimitDb(request, {
    max: 5,
    windowMs: 60_000,
    scope: "forgot-password-route",
  });
  if (!limit.success) {
    return NextResponse.json(
      { error: "Too many reset requests. Please try again in a minute." },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }
  try {
    const body = await request.json();
    const email = (body.email || "").trim();

    if (!email) {
      return NextResponse.json(
        { error: "Email address is required." },
        { status: 400 }
      );
    }

    // Basic email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
      request.headers.get("x-real-ip") ??
      null;
    const userAgent = request.headers.get("user-agent") ?? null;

    // Always return success to avoid user enumeration
    await createPasswordResetRequest({ email, ipAddress: ip, userAgent });

    return NextResponse.json({
      success: true,
      message:
        "If an account exists for this email, an administrator has been notified and will review your request.",
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("Forgot password error:", message);
    // Still return success to avoid leaking info
    return NextResponse.json({
      success: true,
      message:
        "If an account exists for this email, an administrator has been notified and will review your request.",
    });
  }
}
