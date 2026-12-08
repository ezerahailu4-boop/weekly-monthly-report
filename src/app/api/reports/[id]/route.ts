import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getReportingWindowStatus } from "@/lib/portalSettings";
import { getUserSubmissionAccess, type SubmissionAccessStatus } from "@/lib/lateGrace";
import { formatEthDateLabel } from "@/lib/warnings";
import {
  notifyAdminsReportSubmitted,
  notifyAuthorReportReviewed,
} from "@/lib/telegram";
import { createNotification, recordActivity } from "@/lib/activity";
import type { ReportType } from "@/types/report";

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  // Verify ownership or admin/super_admin role
  const existingRows = await sql`
    SELECT id, user_id, company_id, report_type, period_start, period_end,
           status, is_late, submitted_at, late_warning_id, late_period_label,
           reviewed_by, reviewed_at
    FROM reports
    WHERE id = ${id}
    LIMIT 1;
  `;

  if (existingRows.length === 0) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }

  const report = existingRows[0];
  const isPrivileged =
    user.role === "super_admin" ||
    (user.role === "admin" && report.company_id === user.company_id);
  if (report.user_id !== user.id && !isPrivileged) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let graceAccess: SubmissionAccessStatus | null = null;
  const isRevisionResubmit = report.status === "revision_requested";
  if (user.role === "employee" && !isRevisionResubmit) {
    const windowStatus = await getReportingWindowStatus();
    graceAccess = await getUserSubmissionAccess(
      user.id,
      windowStatus,
      String(report.report_type) as ReportType
    );
    if (!graceAccess.canSubmit) {
      const pendingWarn = graceAccess.pendingUnacknowledgedWarning;
      const msg = pendingWarn
        ? `Reporting submissions & edits are locked. Acknowledge your active warning (${pendingWarn.period_label}) to unlock a 48-hour late submission window.`
        : `Reporting submissions & edits are currently locked. ${windowStatus.countdownLabel}.`;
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

  try {
    const body = await request.json();
    const { period_start, period_end, status, data, review_notes } = body;
    if (
      status !== undefined &&
      !["draft", "submitted", "revision_requested", "reviewed"].includes(status)
    ) {
      return NextResponse.json(
        { error: "Invalid report status." },
        { status: 400 }
      );
    }
    if (!isPrivileged && (status === "reviewed" || status === "revision_requested")) {
      return NextResponse.json(
        { error: "Only management can approve or request revisions on reports." },
        { status: 403 }
      );
    }
    const nextReviewNotes =
      isPrivileged && typeof review_notes === "string"
        ? review_notes.trim() || null
        : null;

    const isBecomingSubmitted =
      status === "submitted" && report.status !== "submitted";
    const isLateTransition =
      isBecomingSubmitted &&
      Boolean(graceAccess?.isLateGrace && graceAccess.activeGraceWarning);
    const lateWarning = isLateTransition ? graceAccess!.activeGraceWarning! : null;
    const nextSubmittedAt =
      isBecomingSubmitted
        ? new Date().toISOString()
        : report.submitted_at
          ? typeof report.submitted_at === "string"
            ? report.submitted_at
            : report.submitted_at.toISOString()
          : null;
    const nextIsLate = isLateTransition ? true : Boolean(report.is_late);
    const nextLateWarningId = isLateTransition
      ? lateWarning!.id
      : report.late_warning_id
        ? String(report.late_warning_id)
        : null;
    const nextLatePeriodLabel = isLateTransition
      ? lateWarning!.period_label
      : report.late_period_label
        ? String(report.late_period_label)
        : null;

    // Determine reviewed metadata
    const isMarkingReviewed = status === "reviewed";
    const isReopening =
      status === "submitted" || status === "draft" || status === "revision_requested";
    const nextReviewedBy = isMarkingReviewed
      ? user.id
      : isReopening
        ? null
        : report.reviewed_by;
    const nextReviewedAt = isMarkingReviewed
      ? new Date().toISOString()
      : isReopening
        ? null
        : report.reviewed_at;

    let updatedRows;
    if (data !== undefined) {
      updatedRows = await sql`
        UPDATE reports
        SET period_start = COALESCE(${period_start}, period_start),
            period_end = COALESCE(${period_end}, period_end),
            status = COALESCE(${status}, status),
            data = ${JSON.stringify(data)},
            is_late = ${nextIsLate},
            submitted_at = ${nextSubmittedAt},
            late_warning_id = ${nextLateWarningId},
            late_period_label = ${nextLatePeriodLabel},
            review_notes = COALESCE(${nextReviewNotes}, review_notes),
            reviewed_by = ${nextReviewedBy},
            reviewed_at = ${nextReviewedAt},
            updated_at = now()
        WHERE id = ${id}
        RETURNING id, report_type, status, is_late, submitted_at, late_warning_id,
                  late_period_label, review_notes, reviewed_by, reviewed_at, updated_at;
      `;
    } else {
      updatedRows = await sql`
        UPDATE reports
        SET status = COALESCE(${status}, status),
            is_late = ${nextIsLate},
            submitted_at = ${nextSubmittedAt},
            late_warning_id = ${nextLateWarningId},
            late_period_label = ${nextLatePeriodLabel},
            review_notes = COALESCE(${nextReviewNotes}, review_notes),
            reviewed_by = ${nextReviewedBy},
            reviewed_at = ${nextReviewedAt},
            updated_at = now()
        WHERE id = ${id}
        RETURNING id, report_type, status, is_late, submitted_at, late_warning_id,
                  late_period_label, review_notes, reviewed_by, reviewed_at, updated_at;
      `;
    }

    if (isLateTransition && lateWarning) {
      await sql`
        UPDATE disciplinary_warnings
        SET grace_consumed_at = now(),
            grace_report_id = ${id}
        WHERE id = ${lateWarning.id};
      `;
    }

    if (status === "reviewed" || status === "revision_requested" || (isPrivileged && status === "draft")) {
      const approved = status === "reviewed";
      await recordActivity({
        actorId: user.id,
        action: approved ? "approved report" : "requested revisions",
        entityType: "report",
        entityId: id,
        details: { notes: nextReviewNotes },
      });
      if (report.user_id !== user.id) {
        await createNotification({
          userId: report.user_id,
          title: approved ? "Report approved" : "Revisions requested",
          message: approved
            ? `${user.full_name} approved your report.`
            : `${user.full_name} requested changes to your report${nextReviewNotes ? `: ${nextReviewNotes}` : "."}`,
          href: `/reports/${id}`,
          kind: approved ? "success" : "warning",
        });
      }
    } else if (isBecomingSubmitted) {
      const submittedAtLabel = nextSubmittedAt
        ? formatEthDateLabel(nextSubmittedAt)
        : null;
      await recordActivity({
        actorId: user.id,
        action: isLateTransition
          ? `submitted late (after warning: ${nextLatePeriodLabel || ""})`
          : "submitted",
        entityType: "report",
        entityId: id,
        details: { isLate: isLateTransition, submittedAt: nextSubmittedAt },
      });

      const admins =
        user.role === "super_admin"
          ? await sql`SELECT id FROM users WHERE role = 'super_admin' AND id <> ${user.id};`
          : await sql`SELECT id FROM users WHERE role IN ('admin', 'super_admin') AND company_id = ${user.company_id} AND id <> ${user.id};`;

      await Promise.all(
        admins.map((admin) =>
          createNotification({
            userId: admin.id,
            title: isLateTransition ? "Late report submitted" : "Report submitted",
            message: isLateTransition
              ? `${user.full_name} missed the deadline and submitted a late ${report.report_type} report (${nextLatePeriodLabel || ""}) on ${submittedAtLabel}.`
              : `${user.full_name} submitted a ${report.report_type} report.`,
            href: `/reports/${id}`,
            kind: isLateTransition ? "warning" : "info",
          })
        )
      );

      const origin =
        request.headers.get("origin") ||
        request.headers.get("referer")?.split("/").slice(0, 3).join("/") ||
        null;

      notifyAdminsReportSubmitted({
        reportId: id,
        reportType: String(report.report_type),
        authorName: user.full_name,
        authorDepartment: user.department,
        periodStart: String(report.period_start),
        periodEnd: String(report.period_end),
        portalOrigin: origin,
        companyId: report.company_id ? String(report.company_id) : null,
        isLate: isLateTransition,
        latePeriodLabel: nextLatePeriodLabel,
        submittedAtLabel,
      }).catch((err) => {
        console.error("Telegram admin submission notification failed:", {
          reportId: id,
          error: err instanceof Error ? err.message : String(err),
        });
      });
    } else if (data !== undefined) {
      await recordActivity({
        actorId: user.id,
        action: "edited report",
        entityType: "report",
        entityId: id,
      });
    }

    if (isMarkingReviewed && !report.reviewed_by) {
      const origin =
        request.headers.get("origin") ||
        request.headers.get("referer")?.split("/").slice(0, 3).join("/") ||
        null;
      notifyAuthorReportReviewed({
        reportId: id,
        reportType: updatedRows[0].report_type,
        reviewerName: user.full_name,
        reviewNotes: nextReviewNotes,
        portalOrigin: origin,
        authorUserId: report.user_id,
      }).catch((err) => {
        console.error("Telegram review notification failed:", {
          reportId: id,
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }

    return NextResponse.json({ success: true, report: updatedRows[0] });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Database error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  const existingRows = await sql`
    SELECT id, user_id, company_id, report_type FROM reports WHERE id = ${id} LIMIT 1;
  `;

  if (existingRows.length === 0) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }

  const report = existingRows[0];
  const isPrivileged =
    user.role === "super_admin" ||
    (user.role === "admin" && report.company_id === user.company_id);
  if (report.user_id !== user.id && !isPrivileged) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (user.role === "employee") {
    const windowStatus = await getReportingWindowStatus();
    const graceAccess = await getUserSubmissionAccess(
      user.id,
      windowStatus,
      String(report.report_type) as ReportType
    );
    if (!graceAccess.canSubmit) {
      return NextResponse.json(
        {
          error: `Report modifications are locked while the reporting window is closed. ${windowStatus.countdownLabel}.`,
          windowClosed: true,
        },
        { status: 403 }
      );
    }
  }

  try {
    await sql`DELETE FROM reports WHERE id = ${id};`;
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Database error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
