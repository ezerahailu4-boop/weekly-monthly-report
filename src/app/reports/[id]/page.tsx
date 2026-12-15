import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getCompanySettings, getPortalSettings, getReportingWindowStatus } from "@/lib/portalSettings";
import { getUserSubmissionAccess } from "@/lib/lateGrace";
import { formatEthDateLabel } from "@/lib/warnings";
import { renderReportHtml } from "@/lib/reportHtml";
import { StatusBadge } from "@/components/StatusBadge";
import { ReportActionButtons } from "@/components/ReportActionButtons";
import {
  ReportCommentsSection,
  type ReportCommentRow,
} from "@/components/ReportCommentsSection";
import {
  IconAlertCircle,
  IconBuilding,
  IconCalendar,
  IconClock,
  IconMessageSquare,
  IconSend,
  IconUser,
} from "@/components/Icons";
import { formatDate } from "@/lib/dateUtils";
import type { ReportRow, ReportType } from "@/types/report";

export const dynamic = "force-dynamic";

export default async function ReportDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/reports/${id}`);

  const rows = await sql`
    SELECT r.id, r.user_id, r.company_id, c.name as company_name, r.report_type,
           to_char(r.period_start, 'YYYY-MM-DD') as period_start,
           to_char(r.period_end, 'YYYY-MM-DD') as period_end,
           r.status, r.data, r.is_late, r.submitted_at, r.late_warning_id, r.late_period_label,
           r.review_notes, r.reviewed_by, r.reviewed_at,
           r.created_at, r.updated_at,
           u.full_name, u.department, u.role,
           rev.full_name as reviewer_name
    FROM reports r
    LEFT JOIN companies c ON r.company_id = c.id
    LEFT JOIN users u ON r.user_id = u.id
    LEFT JOIN users rev ON r.reviewed_by = rev.id
    WHERE r.id = ${id}
    LIMIT 1;
  `;

  if (rows.length === 0) notFound();

  const row = rows[0];

  const canReview = user.role === "super_admin" || (user.role === "admin" && row.company_id === user.company_id);
  const isOwner = user.id === row.user_id;
  const canView = isOwner || user.role === "admin" || user.role === "super_admin";

  if (!canView) {
    return (
      <div className="mx-auto max-w-xl px-4 sm:px-6 lg:px-8 py-12 sm:py-16 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <IconAlertCircle size={32} />
        </div>
        <h2 className="mt-6 text-xl font-bold text-foreground">You cannot open this report</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          You do not have permission to view report <code className="font-mono text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded">{id}</code>.
          It may belong to a different company, or your access may have changed.
        </p>
        <div className="mt-8">
          <Link href="/dashboard" className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-brand-foreground shadow-md hover:-translate-y-0.5 hover:shadow-lg transition-all">
            <IconBuilding size={14} /> Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const [windowStatus, settings] = await Promise.all([
    getReportingWindowStatus(),
    row.company_id ? getCompanySettings(row.company_id) : getPortalSettings(),
  ]);
  const graceAccess = canReview
    ? null
    : await getUserSubmissionAccess(
        user.id,
        windowStatus,
        String(row.report_type) as ReportType
      );
  const [activityRows, commentRows] = await Promise.all([
    sql`
      SELECT a.action, a.details, a.created_at, u.full_name AS actor_name
      FROM activity_log a LEFT JOIN users u ON a.actor_id = u.id
      WHERE a.entity_type = 'report' AND a.entity_id = ${id}
      ORDER BY a.created_at DESC LIMIT 12;
    `,
    sql`
      SELECT c.id, c.user_id, c.message, c.created_at,
             u.full_name AS author_name, u.role AS author_role, u.department AS author_department
      FROM report_comments c
      LEFT JOIN users u ON c.user_id = u.id
      WHERE c.report_id = ${id}
      ORDER BY c.created_at ASC;
    `,
  ]);
  const initialComments: ReportCommentRow[] = commentRows.map((c) => ({
    id: String(c.id),
    user_id: c.user_id ? String(c.user_id) : null,
    message: String(c.message),
    created_at:
      typeof c.created_at === "string"
        ? c.created_at
        : (c.created_at as Date).toISOString(),
    author_name: c.author_name ? String(c.author_name) : null,
    author_role: c.author_role ? String(c.author_role) : null,
    author_department: c.author_department ? String(c.author_department) : null,
  }));
  const windowLocked = !windowStatus.isOpen && !graceAccess?.canSubmit && !canReview;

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
    created_at: typeof row.created_at === "string" ? row.created_at : row.created_at.toISOString(),
    updated_at: typeof row.updated_at === "string" ? row.updated_at : row.updated_at.toISOString(),
    author_name: row.full_name,
    author_department: row.department,
    review_notes: row.review_notes,
    reviewed_by: row.reviewed_by,
    reviewed_at: row.reviewed_at ? (typeof row.reviewed_at === "string" ? row.reviewed_at : row.reviewed_at.toISOString()) : null,
    reviewer_name: row.reviewer_name,
    profiles: {
      full_name: row.full_name,
      department: row.department,
    },
  };

  const html = await renderReportHtml(report, settings.letterhead_config);
  const bodyMatch = html.match(/<body>([\s\S]*)<\/body>/);
  const bodyHtml = bodyMatch ? bodyMatch[1] : html;

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Navigation & Actions Top Bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-border pb-6 no-print">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
            <Link href="/dashboard" className="hover:text-foreground transition-colors">
              Dashboard
            </Link>
            <span>/</span>
            <span className="capitalize text-foreground font-semibold">{report.report_type} Report</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground capitalize">
            {report.report_type} Performance Report
          </h1>
        </div>

        <ReportActionButtons
          reportId={report.id}
          currentStatus={report.status}
          currentNotes={report.review_notes}
          isOwner={isOwner}
          isAdmin={canReview}
          isSuperAdmin={user.role === "super_admin"}
          windowLocked={windowLocked}
        />
      </div>

      {/* Revision Requested Notice for Author */}
      {report.status === "revision_requested" && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-3 no-print">
          <IconAlertCircle size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Revisions Requested by Management</p>
            <p className="mt-0.5">
              Please review the executive feedback below, click <strong>Edit</strong> to update your report, and then click{" "}
              <strong>&quot;Resubmit to Management&quot;</strong>.
            </p>
          </div>
        </div>
      )}

      {/* Draft Notice for Author */}
      {report.status === "draft" && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-3 no-print">
          <IconSend size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Private In-Progress Draft</p>
            <p className="mt-0.5">
              This report is currently only visible to you. When you are ready for management review, click{" "}
              <strong>&quot;Submit to Management&quot;</strong> in the toolbar above to submit it to the Admin and Direction review queues.
            </p>
          </div>
        </div>
      )}

      {/* Late Submission Audit Banner */}
      {report.is_late && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-800 dark:text-rose-200 flex flex-wrap items-start justify-between gap-3 no-print">
          <div className="flex items-start gap-3">
            <IconClock size={18} className="text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Late Submission — Missed Reporting Deadline</p>
              <p className="mt-0.5">
                {report.late_period_label ? (
                  <>
                    Overdue period: <strong>{report.late_period_label}</strong> ·{" "}
                  </>
                ) : null}
                Submitted on{" "}
                <strong className="font-mono">
                  {formatEthDateLabel(report.submitted_at || report.created_at)}
                </strong>{" "}
                during the 48-hour post-warning grace window.
              </p>
            </div>
          </div>
          {report.late_warning_id && (
            <Link
              href={`/warnings/${report.late_warning_id}`}
              className="rounded-lg border border-rose-500/30 bg-card px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 shrink-0"
            >
              View Related Warning &rarr;
            </Link>
          )}
        </div>
      )}

      {/* Executive Review Guidance Note Banner */}
      {report.review_notes && (
          <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-4 text-xs text-blue-900 dark:text-brand no-print">
          <div className="flex items-center justify-between mb-1.5">
            <span className="font-bold flex items-center gap-1.5 text-brand dark:text-brand">
              <IconMessageSquare size={14} className="text-blue-600 dark:text-blue-400" />
              Executive Leadership Feedback &amp; Directives
            </span>
            {report.reviewer_name && (
              <span className="text-[11px] text-blue-700 dark:text-blue-300">
                Reviewed by {report.reviewer_name}
              </span>
            )}
          </div>
          <p className="whitespace-pre-wrap leading-relaxed text-blue-900 dark:text-brand">
            {report.review_notes}
          </p>
        </div>
      )}

      <ReportCommentsSection
        reportId={report.id}
        initialComments={initialComments}
        canComment={isOwner || canReview}
      />

      <section className="rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5 no-print" aria-labelledby="activity-title">
        <div className="flex items-start justify-between gap-4">
          <div><h2 id="activity-title" className="text-sm font-bold text-foreground">Activity history</h2><p className="mt-0.5 text-xs text-muted-foreground">A record of report submissions and management actions.</p></div>
          <span className="rounded-full bg-muted px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">{activityRows.length} events</span>
        </div>
        <ol className="mt-4 space-y-3">
          {activityRows.map((activity, index) => <li key={`${activity.action}-${index}`} className="flex gap-3">
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${index === 0 ? "bg-accent" : "bg-border"}`} />
            <div className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
              <p className="text-xs text-foreground"><span className="font-semibold">{activity.actor_name || "Former user"}</span> {activity.action}</p>
              <time className="shrink-0 text-[10px] text-muted-foreground" dateTime={new Date(activity.created_at).toISOString()}>{formatDate(typeof activity.created_at === "string" ? activity.created_at : activity.created_at.toISOString())}</time>
            </div>
          </li>)}
          {activityRows.length === 0 && <li className="text-xs text-muted-foreground">No changes have been recorded yet.</li>}
        </ol>
      </section>

      {/* Governance Lifecycle Stepper */}
      <div className="rounded-xl border border-border bg-card p-4 shadow-xs no-print">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
          {/* Step 1 */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground text-[10px] font-bold">
              ✓
            </div>
            <div>
              <p className="font-semibold text-foreground">Authored</p>
              <p className="text-[10px] text-muted-foreground" suppressHydrationWarning>
                {formatDate(report.created_at)}
              </p>
            </div>
          </div>

          <div
            className={`hidden sm:block h-0.5 flex-1 mx-3 ${
              report.status !== "draft" ? "bg-accent" : "bg-border"
            }`}
          />

          {/* Step 2 */}
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold ${
                report.status !== "draft"
                  ? "bg-accent text-accent-foreground"
                  : "bg-muted text-muted-foreground border border-border"
              }`}
            >
              {report.status !== "draft" ? "✓" : "2"}
            </div>
            <div>
              <p className="font-semibold text-foreground">Submitted to Leadership</p>
              <p className="text-[10px] text-muted-foreground">
                {report.status !== "draft" ? "In Executive Review Queue" : "Private Draft"}
              </p>
            </div>
          </div>

          <div
            className={`hidden sm:block h-0.5 flex-1 mx-3 ${
              report.status === "reviewed" ? "bg-blue-600 dark:bg-blue-500" : "bg-border"
            }`}
          />

          {/* Step 3 */}
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold ${
                report.status === "reviewed"
                  ? "bg-blue-600 dark:bg-blue-500 text-white"
                  : "bg-muted text-muted-foreground border border-border"
              }`}
            >
              {report.status === "reviewed" ? "✓" : "3"}
            </div>
            <div>
              <p className="font-semibold text-foreground">Executive Sign-off</p>
              <p className="text-[10px] text-muted-foreground">
                {report.status === "reviewed"
                  ? `Approved by ${report.reviewer_name || "Executive"}`
                  : "Awaiting Sign-off"}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Executive Meta Card */}
      <div className="rounded-xl border border-border bg-card p-4 sm:p-5 shadow-xs no-print">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 text-xs">
          <div>
            <p className="text-muted-foreground font-medium">Prepared By</p>
            <div className="flex items-center gap-1.5 font-semibold text-foreground mt-1">
              <IconUser size={14} className="text-muted-foreground" />
              <span>{report.profiles?.full_name || "Employee"}</span>
            </div>
          </div>

          <div>
            <p className="text-muted-foreground font-medium">Department / Entity</p>
            <div className="flex items-center gap-1.5 font-semibold text-foreground mt-1">
              <IconBuilding size={14} className="text-muted-foreground" />
              <span>{report.profiles?.department || "Yetaf Holding"}</span>
            </div>
          </div>

          <div>
            <p className="text-muted-foreground font-medium">Reporting Window</p>
            <div className="flex items-center gap-1.5 font-semibold text-foreground mt-1 tabular-nums">
              <IconCalendar size={14} className="text-muted-foreground" />
              <span>
                {report.period_start} &rarr; {report.period_end}
              </span>
            </div>
          </div>

          <div>
            <p className="text-muted-foreground font-medium">Workflow Status</p>
            <div className="mt-1">
              <StatusBadge status={report.status} />
            </div>
          </div>
        </div>
      </div>

      {/* Official Document Rendering Sheet */}
      <div className="relative rounded-xl border border-slate-200 bg-white p-4 shadow-sm report-render sm:p-8 lg:p-10">
        <div dangerouslySetInnerHTML={{ __html: bodyHtml }} />
      </div>
    </div>
  );
}
