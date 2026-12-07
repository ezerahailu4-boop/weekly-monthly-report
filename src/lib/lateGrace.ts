import { sql } from "@/lib/db";
import { formatCountdown, type ReportingWindowStatus } from "@/lib/windowSchedule";
import type { ReportType } from "@/types/report";
import type { WarningLevel } from "@/types/warning";

export const GRACE_PERIOD_HOURS = 48;
export const GRACE_PERIOD_MS = GRACE_PERIOD_HOURS * 60 * 60 * 1000;

export function computeGraceExpiry(
  acknowledgedAtIso: string,
  graceHours: number = GRACE_PERIOD_HOURS
): string {
  const baseMs = new Date(acknowledgedAtIso).getTime();
  const safeBase = Number.isFinite(baseMs) ? baseMs : Date.now();
  return new Date(safeBase + graceHours * 60 * 60 * 1000).toISOString();
}

export function isGraceWindowActive(
  warning: {
    status: string;
    acknowledged_at?: string | null;
    grace_expires_at?: string | null;
    grace_consumed_at?: string | null;
  },
  nowMs: number = Date.now()
): boolean {
  if (warning.status !== "acknowledged") return false;
  if (warning.grace_consumed_at) return false;
  if (!warning.grace_expires_at) return false;
  const expiresMs = new Date(warning.grace_expires_at).getTime();
  if (!Number.isFinite(expiresMs)) return false;
  return expiresMs > nowMs;
}

export function formatGraceRemaining(
  expiresAtIso: string,
  nowMs: number = Date.now()
): string {
  const expiresMs = new Date(expiresAtIso).getTime();
  if (!Number.isFinite(expiresMs)) return "Expired";
  const diffMins = Math.floor((expiresMs - nowMs) / 60000);
  if (diffMins <= 0) return "Expired";
  return `${formatCountdown(diffMins)} remaining`;
}

export interface ActiveGraceWarningInfo {
  id: string;
  report_type: ReportType;
  period_start: string;
  period_end: string;
  period_label: string;
  warning_level: WarningLevel;
  strike_number: number;
  acknowledged_at: string;
  grace_expires_at: string;
  remainingLabel: string;
}

export interface PendingWarningInfo {
  id: string;
  report_type: ReportType;
  period_label: string;
  warning_level: WarningLevel;
  strike_number: number;
}

export interface SubmissionAccessStatus {
  canSubmit: boolean;
  isLateGrace: boolean;
  activeGraceWarning: ActiveGraceWarningInfo | null;
  activeGraceWarnings: ActiveGraceWarningInfo[];
  pendingUnacknowledgedWarning: PendingWarningInfo | null;
}

function toIsoOrNull(val: unknown): string | null {
  if (!val) return null;
  if (typeof val === "string") return val;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "object" && "toISOString" in val) {
    return (val as { toISOString: () => string }).toISOString();
  }
  return String(val);
}

/**
 * Determine whether an employee can create/edit/submit reports right now:
 * - Allowed when the scheduled reporting window is open, OR
 * - Allowed during a 48-hour late-submission grace window unlocked by acknowledging a warning.
 */
export async function getUserSubmissionAccess(
  userId: string,
  windowStatus: ReportingWindowStatus,
  requiredReportType?: ReportType
): Promise<SubmissionAccessStatus> {
  if (windowStatus.isOpen) {
    return {
      canSubmit: true,
      isLateGrace: false,
      activeGraceWarning: null,
      activeGraceWarnings: [],
      pendingUnacknowledgedWarning: null,
    };
  }

  try {
    const rows = await sql`
      SELECT id, report_type,
             to_char(period_start, 'YYYY-MM-DD') AS period_start,
             to_char(period_end, 'YYYY-MM-DD') AS period_end,
             period_label, warning_level, strike_number, status,
             acknowledged_at, grace_expires_at, grace_consumed_at
      FROM disciplinary_warnings
      WHERE user_id = ${userId}
        AND status IN ('active', 'acknowledged')
      ORDER BY created_at DESC;
    `;

    const nowMs = Date.now();
    const activeGraceWarnings: ActiveGraceWarningInfo[] = [];
    let pendingUnacknowledgedWarning: PendingWarningInfo | null = null;

    for (const r of rows) {
      const status = String(r.status);
      const reportType = String(r.report_type) as ReportType;
      const ackIso = toIsoOrNull(r.acknowledged_at);
      const expIso = toIsoOrNull(r.grace_expires_at);
      const consumedIso = toIsoOrNull(r.grace_consumed_at);

      if (
        status === "active" &&
        !pendingUnacknowledgedWarning &&
        (!requiredReportType || reportType === requiredReportType)
      ) {
        pendingUnacknowledgedWarning = {
          id: String(r.id),
          report_type: reportType,
          period_label: String(r.period_label),
          warning_level: String(r.warning_level) as WarningLevel,
          strike_number: Number(r.strike_number),
        };
      }

      if (
        isGraceWindowActive(
          {
            status,
            acknowledged_at: ackIso,
            grace_expires_at: expIso,
            grace_consumed_at: consumedIso,
          },
          nowMs
        ) &&
        ackIso &&
        expIso
      ) {
        activeGraceWarnings.push({
          id: String(r.id),
          report_type: reportType,
          period_start: String(r.period_start),
          period_end: String(r.period_end),
          period_label: String(r.period_label),
          warning_level: String(r.warning_level) as WarningLevel,
          strike_number: Number(r.strike_number),
          acknowledged_at: ackIso,
          grace_expires_at: expIso,
          remainingLabel: formatGraceRemaining(expIso, nowMs),
        });
      }
    }

    const matchedGrace = requiredReportType
      ? activeGraceWarnings.find((w) => w.report_type === requiredReportType) || null
      : activeGraceWarnings[0] || null;

    return {
      canSubmit: Boolean(matchedGrace),
      isLateGrace: Boolean(matchedGrace),
      activeGraceWarning: matchedGrace,
      activeGraceWarnings,
      pendingUnacknowledgedWarning:
        pendingUnacknowledgedWarning ||
        (rows.find((r) => r.status === "active")
          ? {
              id: String(rows.find((r) => r.status === "active")!.id),
              report_type: String(rows.find((r) => r.status === "active")!.report_type) as ReportType,
              period_label: String(rows.find((r) => r.status === "active")!.period_label),
              warning_level: String(rows.find((r) => r.status === "active")!.warning_level) as WarningLevel,
              strike_number: Number(rows.find((r) => r.status === "active")!.strike_number),
            }
          : null),
    };
  } catch (err) {
    console.error("Failed to evaluate late-submission grace access:", err);
    return {
      canSubmit: false,
      isLateGrace: false,
      activeGraceWarning: null,
      activeGraceWarnings: [],
      pendingUnacknowledgedWarning: null,
    };
  }
}
