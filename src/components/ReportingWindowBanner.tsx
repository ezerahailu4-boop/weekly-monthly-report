import Link from "next/link";
import { IconAlertCircle, IconCheckSquare, IconClock, IconLock, IconShield } from "./Icons";
import type { ReportingWindowStatus } from "@/lib/windowSchedule";
import type { PendingWarningInfo, SubmissionAccessStatus } from "@/lib/lateGrace";

export function ReportingWindowBanner({
  status,
  isPrivileged = false,
  graceAccess = null,
}: {
  status: ReportingWindowStatus;
  isPrivileged?: boolean;
  graceAccess?: SubmissionAccessStatus | null;
}) {
  const isOpen = status.isOpen;
  const activeGrace = !isOpen && !isPrivileged ? graceAccess?.activeGraceWarning ?? null : null;
  const pendingWarn = !isOpen && !isPrivileged && !activeGrace ? graceAccess?.pendingUnacknowledgedWarning ?? null : null;

  return (
    <div
      className={`rounded-xl border p-4 sm:p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4 transition-colors ${
        isOpen
          ? "border-emerald-500/30 bg-emerald-500/10"
          : activeGrace
            ? "border-sky-500/35 bg-sky-500/10"
            : "border-amber-500/30 bg-amber-500/10"
      }`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
            isOpen
              ? "bg-emerald-500/20 text-emerald-800 dark:text-emerald-300"
              : activeGrace
                ? "bg-sky-500/20 text-sky-800 dark:text-sky-300"
                : "bg-amber-500/20 text-amber-800 dark:text-amber-300"
          }`}
        >
          {isOpen || activeGrace ? <IconClock size={18} /> : <IconLock size={18} />}
        </div>

        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                isOpen
                  ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30"
                  : activeGrace
                    ? "bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/30"
                    : "bg-amber-500/15 text-amber-900 dark:text-amber-300 border-amber-500/30"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isOpen
                    ? "bg-emerald-500 animate-pulse"
                    : activeGrace
                      ? "bg-sky-500 animate-pulse"
                      : "bg-amber-500"
                }`}
              />
              {isOpen
                ? "Reporting Window OPEN"
                : activeGrace
                  ? "48h Late Submission Grace OPEN"
                  : "Reporting Window CLOSED"}
            </span>

            <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
              {status.currentEthTimeLabel}
            </span>
          </div>

          <p className="text-xs sm:text-sm font-semibold text-foreground">
            {activeGrace
              ? `Late ${activeGrace.report_type} submission unlocked for ${activeGrace.period_label} (${activeGrace.remainingLabel}).`
              : status.countdownLabel}
          </p>

          <p className="text-[11px] text-muted-foreground">
            Schedule: Opens <strong className="text-foreground">{status.openLabel}</strong> &rarr; Closes{" "}
            <strong className="text-foreground">{status.closeLabel}</strong>
            {activeGrace && (
              <> · Submission will be logged as <strong className="text-foreground">Late (after warning)</strong> with exact date &amp; time.</>
            )}
            {!isOpen && !isPrivileged && !activeGrace && pendingWarn && (
              <> · You have an active warning ({pendingWarn.period_label}). Acknowledge it to unlock a 48h late submission window.</>
            )}
            {!isOpen && !isPrivileged && !activeGrace && !pendingWarn && (
              <> · Staff report submissions are locked until reopening; your Tasks remain accessible anytime.</>
            )}
            {isPrivileged && !isOpen && (
              <> · Leadership override active: Admins &amp; Direction keep full access anytime.</>
            )}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {isPrivileged ? (
          <Link
            href="/admin?tab=settings"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted shadow-2xs transition-colors"
          >
            <IconShield size={13} className="text-muted-foreground" />
            Configure Schedule
          </Link>
        ) : activeGrace ? (
          <Link
            href={`/reports/new/${activeGrace.report_type}`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-semibold text-brand-foreground hover:opacity-90 shadow-xs transition-all"
          >
            <IconClock size={13} />
            Submit Late {activeGrace.report_type === "monthly" ? "Monthly" : "Weekly"} Report &rarr;
          </Link>
        ) : pendingWarn ? (
          <Link
            href={`/warnings/${pendingWarn.id}`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-destructive px-3.5 py-1.5 text-xs font-semibold text-destructive-foreground hover:opacity-90 shadow-xs transition-all"
          >
            <IconAlertCircle size={13} />
            Acknowledge Warning (48h Unlock) &rarr;
          </Link>
        ) : (
          <Link
            href="/tasks"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted shadow-2xs transition-colors"
          >
            <IconCheckSquare size={13} className="text-accent" />
            View My Tasks
          </Link>
        )}
      </div>
    </div>
  );
}

export function ReportingWindowLockedView({
  status,
  pendingWarning = null,
}: {
  status: ReportingWindowStatus;
  pendingWarning?: PendingWarningInfo | null;
}) {
  return (
    <div className="mx-auto max-w-2xl px-4 sm:px-6 py-12 sm:py-16">
      <div className="rounded-xl border border-border bg-card p-6 sm:p-10 text-center shadow-sm space-y-5">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
          <IconLock size={26} />
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 text-xs font-bold text-amber-700 dark:text-amber-300 border border-amber-500/20">
            Reporting Submissions Closed
          </span>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-foreground">
            Outside Scheduled Reporting Hours
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-lg mx-auto leading-relaxed">
            New report creation, editing, and submission are closed in Ethiopian Time (EAT).{" "}
            <strong className="text-foreground">{status.countdownLabel}</strong>.
          </p>
        </div>

        {pendingWarning && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/8 p-4 text-left space-y-2.5 max-w-md mx-auto">
            <div className="flex items-center gap-2 text-xs font-bold text-rose-700 dark:text-rose-300">
              <IconAlertCircle size={15} />
              <span>Missed Deadline Warning Active ({pendingWarning.period_label})</span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Acknowledge receipt of your{" "}
              <strong className="text-foreground">
                {pendingWarning.warning_level === "verbal_warning"
                  ? "Verbal Warning"
                  : "Written Warning Letter"}
              </strong>{" "}
              to unlock a <strong className="text-foreground">48-hour late submission window</strong>{" "}
              for this overdue {pendingWarning.report_type} report.
            </p>
            <Link
              href={`/warnings/${pendingWarning.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-destructive px-3.5 py-2 text-xs font-semibold text-destructive-foreground hover:opacity-90 transition-all"
            >
              Review &amp; Acknowledge Warning &rarr;
            </Link>
          </div>
        )}

        <div className="rounded-lg border border-border bg-muted/40 p-4 text-xs space-y-1.5 text-left max-w-md mx-auto">
          <div className="flex justify-between gap-2">
            <span className="text-muted-foreground">Current Time (EAT):</span>
            <span className="font-mono font-semibold text-foreground tabular-nums">
              {status.currentEthTimeLabel}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-muted-foreground">Opens:</span>
            <span className="font-semibold text-foreground">{status.openLabel}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-muted-foreground">Closes:</span>
            <span className="font-semibold text-foreground">{status.closeLabel}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground hover:bg-muted transition-colors"
          >
            Back to Dashboard
          </Link>
          <Link
            href="/tasks"
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 transition-all"
          >
            <IconCheckSquare size={14} />
            Open My Assigned Tasks
          </Link>
        </div>
      </div>
    </div>
  );
}
