import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getReportingWindowStatus } from "@/lib/portalSettings";
import { getUserSubmissionAccess } from "@/lib/lateGrace";
import { getWeekBounds } from "@/lib/compliancePeriods";
import { ETHIOPIA_TIMEZONE } from "@/lib/windowSchedule";
import { formatEthDateLabel } from "@/lib/warnings";
import { ReportingWindowLockedView } from "@/components/ReportingWindowBanner";
import WeeklyReportForm from "./WeeklyReportForm";

export const dynamic = "force-dynamic";

export default async function NewWeeklyReportGatePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  let lateBanner: {
    periodLabel: string;
    remainingLabel: string;
    expiresLabel: string;
  } | null = null;

  if (user.role === "employee") {
    const windowStatus = await getReportingWindowStatus();
    const access = await getUserSubmissionAccess(user.id, windowStatus, "weekly");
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

  const todayEthYmd = new Intl.DateTimeFormat("en-CA", {
    timeZone: ETHIOPIA_TIMEZONE,
  }).format(new Date());
  const defaultWeek = getWeekBounds(todayEthYmd);

  return (
    <>
      {lateBanner && (
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 pt-6">
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong className="font-bold">48-Hour Late Submission Grace Active:</strong>{" "}
              You are submitting an overdue weekly report for{" "}
              <strong className="font-semibold">{lateBanner.periodLabel}</strong>. It will be
              flagged to management as <strong>Missed Deadline (Late Submission)</strong> with your
              exact submission date &amp; time.
            </div>
            <span className="font-mono font-semibold shrink-0">
              {lateBanner.remainingLabel} (until {lateBanner.expiresLabel})
            </span>
          </div>
        </div>
      )}
      <WeeklyReportForm
        userId={user.id}
        userName={user.full_name}
        userDepartment={user.department || ""}
        userRole={user.role}
        defaultPeriodStart={defaultWeek.start}
        defaultPeriodEnd={defaultWeek.end}
      />
    </>
  );
}
