import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getReportingWindowStatus } from "@/lib/portalSettings";
import { getUserSubmissionAccess } from "@/lib/lateGrace";
import { formatEthDateLabel } from "@/lib/warnings";
import { ReportingWindowLockedView } from "@/components/ReportingWindowBanner";
import MonthlyReportForm from "./MonthlyReportForm";

export const dynamic = "force-dynamic";

export default async function NewMonthlyReportGatePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  let lateBanner: {
    periodLabel: string;
    remainingLabel: string;
    expiresLabel: string;
  } | null = null;

  if (user.role === "employee") {
    const windowStatus = await getReportingWindowStatus();
    const access = await getUserSubmissionAccess(user.id, windowStatus, "monthly");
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

  return (
    <>
      {lateBanner && (
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 pt-6">
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong className="font-bold">48-Hour Late Submission Grace Active:</strong>{" "}
              You are submitting an overdue monthly report for{" "}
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
      <MonthlyReportForm userName={user.full_name} />
    </>
  );
}
