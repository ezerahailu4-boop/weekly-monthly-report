import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getReportingWindowStatus } from "@/lib/portalSettings";
import { getUserSubmissionAccess } from "@/lib/lateGrace";
import { formatEthDateLabel } from "@/lib/warnings";
import { ReportingWindowLockedView } from "@/components/ReportingWindowBanner";
import { EditReportForm } from "./EditReportForm";
import type { ReportRow, ReportType } from "@/types/report";

export const dynamic = "force-dynamic";

export default async function EditReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const rows = await sql`
    SELECT r.id, r.user_id, r.company_id, c.name as company_name, r.report_type,
           to_char(r.period_start, 'YYYY-MM-DD') as period_start,
           to_char(r.period_end, 'YYYY-MM-DD') as period_end,
           r.status, r.data, r.is_late, r.submitted_at, r.late_warning_id,
           r.late_period_label, r.created_at, r.updated_at
    FROM reports r
    LEFT JOIN companies c ON r.company_id = c.id
    WHERE r.id = ${id}
    LIMIT 1;
  `;

  if (rows.length === 0) notFound();

  const row = rows[0];

  // Only the creator, same-company admin, or super_admin can edit
  const isAuthorized =
    user.id === row.user_id ||
    user.role === "super_admin" ||
    (user.role === "admin" && row.company_id === user.company_id);
  if (!isAuthorized) {
    redirect("/dashboard");
  }

  let lateBanner: { periodLabel: string; remainingLabel: string; expiresLabel: string } | null = null;

  if (user.role === "employee" && row.status !== "revision_requested") {
    const windowStatus = await getReportingWindowStatus();
    const access = await getUserSubmissionAccess(
      user.id,
      windowStatus,
      String(row.report_type) as ReportType
    );
    if (!access.canSubmit) {
      return (
        <ReportingWindowLockedView
          status={windowStatus}
          pendingWarning={access.pendingUnacknowledgedWarning}
        />
      );
    }
    if (access.isLateGrace && access.activeGraceWarning) {
      lateBanner = {
        periodLabel: access.activeGraceWarning.period_label,
        remainingLabel: access.activeGraceWarning.remainingLabel,
        expiresLabel: formatEthDateLabel(access.activeGraceWarning.grace_expires_at),
      };
    }
  }

  const report: ReportRow = {
    id: row.id,
    user_id: row.user_id,
    company_id: row.company_id,
    company_name: row.company_name,
    report_type: row.report_type,
    period_start: row.period_start,
    period_end: row.period_end,
    status: row.status,
    data: row.data,
    is_late: Boolean(row.is_late),
    submitted_at: row.submitted_at
      ? typeof row.submitted_at === "string"
        ? row.submitted_at
        : row.submitted_at.toISOString()
      : null,
    late_warning_id: row.late_warning_id ?? null,
    late_period_label: row.late_period_label ?? null,
    created_at:
      typeof row.created_at === "string"
        ? row.created_at
        : row.created_at.toISOString(),
    updated_at:
      typeof row.updated_at === "string"
        ? row.updated_at
        : row.updated_at.toISOString(),
  };

  return (
    <>
      {lateBanner && (
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 pt-6">
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong className="font-bold">48-Hour Late Submission Grace Active:</strong>{" "}
              Submitting this report for <strong className="font-semibold">{lateBanner.periodLabel}</strong>{" "}
              will flag it as <strong>Missed Deadline (Late Submission)</strong> with exact date &amp; time.
            </div>
            <span className="font-mono font-semibold shrink-0">
              {lateBanner.remainingLabel} (until {lateBanner.expiresLabel})
            </span>
          </div>
        </div>
      )}
      <EditReportForm initialReport={report} />
    </>
  );
}
