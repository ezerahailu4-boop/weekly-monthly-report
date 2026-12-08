import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { deliverWarningTelegram, getWarningById } from "@/lib/warnings";
import { recordActivity, createNotification } from "@/lib/activity";
import { computeGraceExpiry } from "@/lib/lateGrace";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const warning = await getWarningById(id);
  if (!warning) {
    return NextResponse.json({ error: "Warning not found." }, { status: 404 });
  }

  const isPrivileged =
    user.role === "super_admin" ||
    (user.role === "admin" && warning.employee_company_id === user.company_id);
  if (!isPrivileged && warning.user_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.json({ success: true, warning });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const warning = await getWarningById(id);
  if (!warning) {
    return NextResponse.json({ error: "Warning not found." }, { status: 404 });
  }

  const isPrivileged =
    user.role === "super_admin" ||
    (user.role === "admin" && warning.employee_company_id === user.company_id);
  const isOwner = warning.user_id === user.id;

  if (!isPrivileged && !isOwner) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const action = String(body.action || "");

    if (action === "acknowledge") {
      if (!isOwner && !isPrivileged) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      if (warning.status === "revoked") {
        return NextResponse.json(
          { error: "Cannot acknowledge a revoked warning." },
          { status: 400 }
        );
      }

      const ackIso = warning.acknowledged_at || new Date().toISOString();
      const graceExpiresIso =
        warning.grace_expires_at || computeGraceExpiry(ackIso);

      await sql`
        UPDATE disciplinary_warnings
        SET status = 'acknowledged',
            acknowledged_at = COALESCE(acknowledged_at, ${ackIso}::timestamptz),
            grace_expires_at = COALESCE(grace_expires_at, ${graceExpiresIso}::timestamptz)
        WHERE id = ${id};
      `;

      await recordActivity({
        actorId: user.id,
        action: `acknowledged warning (${warning.period_label}) — 48h late submission unlocked`,
        entityType: "warning",
        entityId: id,
        details: {
          reportType: warning.report_type,
          periodLabel: warning.period_label,
          graceExpiresAt: graceExpiresIso,
        },
      });

      const adminsToNotify = await sql`
        SELECT id FROM users
        WHERE id <> ${user.id}
          AND (role = 'super_admin' OR (role = 'admin' AND company_id = ${warning.employee_company_id}));
      `;
      await Promise.allSettled(
        adminsToNotify.map((adm) =>
          createNotification({
            userId: String(adm.id),
            title: "Warning Acknowledged (48h Grace Active)",
            message: `${warning.employee_name || "Employee"} acknowledged ${warning.period_label} warning and unlocked a 48h late report window.`,
            href: `/warnings/${id}`,
            kind: "info",
          })
        )
      );

      const updated = await getWarningById(id);
      return NextResponse.json({ success: true, warning: updated });
    }

    if (!isPrivileged) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (action === "resend_telegram") {
      const origin =
        process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
      const telegram = await deliverWarningTelegram({
        warningId: id,
        portalOrigin: origin,
      });
      const updated = await getWarningById(id);
      return NextResponse.json({
        success: telegram.sent,
        warning: updated,
        telegram,
        error: telegram.error,
      });
    }

    if (action === "revoke") {
      await sql`
        UPDATE disciplinary_warnings
        SET status = 'revoked'
        WHERE id = ${id};
      `;
      const updated = await getWarningById(id);
      return NextResponse.json({ success: true, warning: updated });
    }

    if (action === "restore") {
      await sql`
        UPDATE disciplinary_warnings
        SET status = CASE WHEN acknowledged_at IS NOT NULL THEN 'acknowledged' ELSE 'active' END
        WHERE id = ${id};
      `;
      const updated = await getWarningById(id);
      return NextResponse.json({ success: true, warning: updated });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Database error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

