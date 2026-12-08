import { NextResponse } from "next/server";
import {
  adminReviewResetRequest,
  fulfillResetRequest,
  listResetRequests,
  notifyUserPasswordReset,
} from "@/lib/passwordReset";
import { getCurrentUser, hashPassword } from "@/lib/auth";
import { auditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || (user.role !== "admin" && user.role !== "super_admin")) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || undefined;
    const limit = Math.min(parseInt(searchParams.get("limit") || "50", 10), 100);
    const offset = parseInt(searchParams.get("offset") || "0", 10);

    const requests = await listResetRequests({
      limit,
      offset,
      status,
      companyId: user.role === "admin" ? user.company_id : null,
    });

    return NextResponse.json({ requests });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("List reset requests error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || (user.role !== "admin" && user.role !== "super_admin")) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const body = await request.json();
    const { requestId, action, notes, newPassword } = body;

    if (!requestId || !action || !["approve", "reject", "fulfill"].includes(action)) {
      return NextResponse.json(
        { error: "requestId and action (approve|reject|fulfill) are required." },
        { status: 400 }
      );
    }

    if (action === "fulfill") {
      const trimmedPassword = typeof newPassword === "string" ? newPassword.trim() : "";
      if (trimmedPassword.length < 8) {
        return NextResponse.json(
          { error: "New password must be at least 8 characters long." },
          { status: 400 }
        );
      }

      const newPasswordHash = await hashPassword(trimmedPassword);
      const fulfilled = await fulfillResetRequest({
        requestId: String(requestId),
        newPasswordHash,
        adminId: user.id,
        adminNotes:
          typeof notes === "string" && notes.trim()
            ? notes.trim()
            : "Password set directly by administrator from Reset Requests.",
        companyId: user.role === "admin" ? user.company_id : null,
        actorRole: user.role,
      });

      await Promise.allSettled([
        auditLog({
          actorId: user.id,
          actorEmail: user.email,
          actorRole: user.role,
          action: "password.change",
          resourceType: "user",
          resourceId: fulfilled.userId,
          description: `Administrator fulfilled reset request for ${fulfilled.email}`,
        }),
        notifyUserPasswordReset({
          userId: fulfilled.userId,
          email: fulfilled.email,
        }),
      ]);

      return NextResponse.json({
        success: true,
        status: "fulfilled",
        email: fulfilled.email,
        message: "Password updated and old sessions revoked.",
      });
    }

    const portalOrigin =
      process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;

    const result = await adminReviewResetRequest({
      requestId,
      adminId: user.id,
      action: action as "approve" | "reject",
      notes: notes ?? null,
      companyId: user.role === "admin" ? user.company_id : null,
      actorRole: user.role,
      portalOrigin,
    });

    // Clear unused variable placeholder removed
    return NextResponse.json({
      success: true,
      status: result.status,
      email: result.email,
      resetPath: result.resetPath,
      telegramSent: result.telegramSent,
      message: `Reset request ${action}d.`,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    console.error("Review reset request error:", message);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
