import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getReportingWindowStatus } from "@/lib/portalSettings";
import { getUserSubmissionAccess, type SubmissionAccessStatus } from "@/lib/lateGrace";
import { formatEthDateLabel } from "@/lib/warnings";
import { notifyAdminsReportSubmitted } from "@/lib/telegram";
import { createNotification, recordActivity } from "@/lib/activity";
import type { ReportType } from "@/types/report";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { report_type, period_start, period_end, status, data } = await request.json();
    const safeStatus = status === "draft" ? "draft" : "submitted";

    if (!report_type || !period_start || !period_end || !data) {
      return NextResponse.json(
        { error: "Missing required report parameters." },
        { status: 400 }
      );
    }

    const reportType = (report_type === "monthly" ? "monthly" : "weekly") as ReportType;
    let graceAccess: SubmissionAccessStatus | null = null;

    if (user.role === "employee") {
      const windowStatus = await getReportingWindowStatus();
      graceAccess = await getUserSubmissionAccess(user.id, windowStatus, reportType);
      if (!graceAccess.canSubmit) {
        const pendingWarn = graceAccess.pendingUnacknowledgedWarning;
        const msg = pendingWarn
          ? `Reporting submissions are closed. Please acknowledge your active warning (${pendingWarn.period_label}) to unlock a 48-hour late submission window.`
          : `Reporting submissions are currently closed. ${windowStatus.countdownLabel}.`;
        return NextResponse.json(
          {
            error: msg,
            windowClosed: true,
            pendingWarningId: pendingWarn?.id ?? null,
          },
          { status: 403 }
        );
      }
    }

    const isLateSubmission =
      safeStatus === "submitted" && Boolean(graceAccess?.isLateGrace && graceAccess.activeGraceWarning);
    const lateWarning = isLateSubmission ? graceAccess!.activeGraceWarning! : null;
    const submittedAtIso = safeStatus === "submitted" ? new Date().toISOString() : null;

    const rows = await sql`
      INSERT INTO reports (
        user_id, company_id, report_type, period_start, period_end, status, data,
        is_late, submitted_at, late_warning_id, late_period_label
      )
      VALUES (
        ${user.id},
        ${user.company_id ?? null},
        ${reportType},
        ${period_start},
        ${period_end},
        ${safeStatus},
        ${JSON.stringify(data)},
        ${isLateSubmission},
        ${submittedAtIso},
        ${lateWarning?.id ?? null},
        ${lateWarning?.period_label ?? null}
      )
      RETURNING id, user_id, company_id, report_type, period_start, period_end,
                status, is_late, submitted_at, late_warning_id, late_period_label, created_at;
    `;

    const reportId = String(rows[0].id);

    if (isLateSubmission && lateWarning) {
      await sql`
        UPDATE disciplinary_warnings
        SET grace_consumed_at = now(),
            grace_report_id = ${reportId}
        WHERE id = ${lateWarning.id};
      `;
    }

    await recordActivity({
      actorId: user.id,
      action:
        safeStatus === "draft"
          ? "saved draft"
          : isLateSubmission
            ? `submitted late (after warning: ${lateWarning?.period_label || period_start})`
            : "submitted",
      entityType: "report",
      entityId: reportId,
      details: {
        reportType,
        periodStart: period_start,
        periodEnd: period_end,
        isLate: isLateSubmission,
        submittedAt: submittedAtIso,
      },
    });

    // Notify admins via Telegram & in-app notification when submitted
    if (safeStatus === "submitted") {
      const submittedAtLabel = submittedAtIso ? formatEthDateLabel(submittedAtIso) : null;
      const admins =
        user.role === "super_admin"
          ? await sql`SELECT id FROM users WHERE role = 'super_admin' AND id <> ${user.id};`
          : await sql`SELECT id FROM users WHERE role IN ('admin', 'super_admin') AND company_id = ${user.company_id} AND id <> ${user.id};`;

      await Promise.all(
        admins.map((admin) =>
          createNotification({
            userId: admin.id,
            title: isLateSubmission ? "Late report submitted" : "Report submitted",
            message: isLateSubmission
              ? `${user.full_name} missed the deadline and submitted a late ${reportType} report (${lateWarning?.period_label || period_start}) on ${submittedAtLabel}.`
              : `${user.full_name} submitted a ${reportType} report.`,
            href: `/reports/${reportId}`,
            kind: isLateSubmission ? "warning" : "info",
          })
        )
      );

      const origin =
        request.headers.get("origin") ||
        request.headers.get("referer")?.split("/").slice(0, 3).join("/") ||
        null;

      notifyAdminsReportSubmitted({
        reportId,
        reportType,
        authorName: user.full_name,
        authorDepartment: user.department,
        periodStart: period_start,
        periodEnd: period_end,
        portalOrigin: origin,
        companyId: user.company_id ?? null,
        isLate: isLateSubmission,
        latePeriodLabel: lateWarning?.period_label ?? null,
        submittedAtLabel,
      }).catch((err) => {
        console.error("Telegram admin submission notification failed:", {
          reportId,
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }

    return NextResponse.json({ success: true, report: rows[0] });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Database error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
