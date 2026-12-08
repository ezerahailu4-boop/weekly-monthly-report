import crypto from "crypto";
import { sql } from "./db";
import {
  getAllActiveCompanySettings,
  getCompanySettings,
  getCompanySettingsForUser,
  type PortalSettingsRow,
} from "./portalSettings";
import { getMonthBounds, getWeekBounds } from "./compliancePeriods";
import { ETHIOPIA_TIMEZONE, evaluateReportingWindow } from "./windowSchedule";
import {
  escapeTelegramHtml,
  sendTelegramDocument,
  sendTelegramMessage,
} from "./telegram";
import {
  buildWarningLetterDocx,
  composeWarningLetterContent,
} from "./warningLetter";
import { createNotification } from "./activity";
import type { ReportType } from "@/types/report";
import type {
  DisciplinaryWarningRow,
  WarningLevel,
  WarningTriggerSource,
} from "@/types/warning";

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === "string") return val;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function toIsoOrNull(val: unknown): string | null {
  if (!val) return null;
  if (typeof val === "string") return val;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

export function formatEthDateLabel(val?: string | Date | null): string {
  const dt = val ? (typeof val === "string" ? new Date(val) : val) : new Date();
  return new Intl.DateTimeFormat("en-US", {
    timeZone: ETHIOPIA_TIMEZONE,
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(dt) + " EAT";
}

function mapWarningRow(r: Record<string, unknown>): DisciplinaryWarningRow {
  return {
    id: String(r.id),
    user_id: String(r.user_id),
    issued_by: r.issued_by ? String(r.issued_by) : null,
    report_type: r.report_type as ReportType,
    period_start: String(r.period_start),
    period_end: String(r.period_end),
    period_label: String(r.period_label),
    strike_number: Number(r.strike_number),
    warning_level: r.warning_level as WarningLevel,
    letter_ref: r.letter_ref ? String(r.letter_ref) : null,
    letter_subject: r.letter_subject ? String(r.letter_subject) : null,
    letter_body: r.letter_body ? String(r.letter_body) : null,
    trigger_source: (r.trigger_source as WarningTriggerSource) || "manual",
    status: (r.status as DisciplinaryWarningRow["status"]) || "active",
    acknowledged_at: toIsoOrNull(r.acknowledged_at),
    grace_expires_at: toIsoOrNull(r.grace_expires_at),
    grace_consumed_at: toIsoOrNull(r.grace_consumed_at),
    grace_report_id: r.grace_report_id ? String(r.grace_report_id) : null,
    telegram_sent_at: toIsoOrNull(r.telegram_sent_at),
    telegram_error: r.telegram_error ? String(r.telegram_error) : null,
    created_at: toIso(r.created_at),
    employee_name: r.employee_name ? String(r.employee_name) : null,
    employee_email: r.employee_email ? String(r.employee_email) : null,
    employee_department: r.employee_department ? String(r.employee_department) : null,
    employee_company_id: r.employee_company_id ? String(r.employee_company_id) : null,
    employee_telegram_chat_id: r.employee_telegram_chat_id
      ? String(r.employee_telegram_chat_id)
      : null,
    issued_by_name: r.issued_by_name ? String(r.issued_by_name) : null,
  };
}

export async function getWarningsList(
  userId?: string | null,
  companyId?: string | null
): Promise<DisciplinaryWarningRow[]> {
  try {
    const rows = userId
      ? await sql`
          SELECT w.id, w.user_id, w.issued_by, w.report_type,
                 to_char(w.period_start, 'YYYY-MM-DD') AS period_start,
                 to_char(w.period_end, 'YYYY-MM-DD') AS period_end,
                 w.period_label, w.strike_number, w.warning_level,
                 w.letter_ref, w.letter_subject, w.letter_body,
                 w.trigger_source, w.status, w.acknowledged_at,
                 w.grace_expires_at, w.grace_consumed_at, w.grace_report_id,
                 w.telegram_sent_at, w.telegram_error, w.created_at,
                 u.full_name AS employee_name, u.email AS employee_email,
                 u.department AS employee_department,
                 u.company_id AS employee_company_id,
                 u.telegram_chat_id AS employee_telegram_chat_id,
                 ib.full_name AS issued_by_name
          FROM disciplinary_warnings w
          JOIN users u ON w.user_id = u.id
          LEFT JOIN users ib ON w.issued_by = ib.id
          WHERE w.user_id = ${userId}
          ORDER BY w.created_at DESC;
        `
      : companyId
        ? await sql`
          SELECT w.id, w.user_id, w.issued_by, w.report_type,
                 to_char(w.period_start, 'YYYY-MM-DD') AS period_start,
                 to_char(w.period_end, 'YYYY-MM-DD') AS period_end,
                 w.period_label, w.strike_number, w.warning_level,
                 w.letter_ref, w.letter_subject, w.letter_body,
                 w.trigger_source, w.status, w.acknowledged_at,
                 w.grace_expires_at, w.grace_consumed_at, w.grace_report_id,
                 w.telegram_sent_at, w.telegram_error, w.created_at,
                 u.full_name AS employee_name, u.email AS employee_email,
                 u.department AS employee_department,
                 u.company_id AS employee_company_id,
                 u.telegram_chat_id AS employee_telegram_chat_id,
                 ib.full_name AS issued_by_name
          FROM disciplinary_warnings w
          JOIN users u ON w.user_id = u.id
          LEFT JOIN users ib ON w.issued_by = ib.id
          WHERE u.company_id = ${companyId}
          ORDER BY w.created_at DESC;
        `
        : await sql`
          SELECT w.id, w.user_id, w.issued_by, w.report_type,
                 to_char(w.period_start, 'YYYY-MM-DD') AS period_start,
                 to_char(w.period_end, 'YYYY-MM-DD') AS period_end,
                 w.period_label, w.strike_number, w.warning_level,
                 w.letter_ref, w.letter_subject, w.letter_body,
                 w.trigger_source, w.status, w.acknowledged_at,
                 w.grace_expires_at, w.grace_consumed_at, w.grace_report_id,
                 w.telegram_sent_at, w.telegram_error, w.created_at,
                 u.full_name AS employee_name, u.email AS employee_email,
                 u.department AS employee_department,
                 u.company_id AS employee_company_id,
                 u.telegram_chat_id AS employee_telegram_chat_id,
                 ib.full_name AS issued_by_name
          FROM disciplinary_warnings w
          JOIN users u ON w.user_id = u.id
          LEFT JOIN users ib ON w.issued_by = ib.id
          ORDER BY w.created_at DESC;
        `;

    return rows.map((r) => mapWarningRow(r as Record<string, unknown>));
  } catch (err) {
    console.error("Error fetching disciplinary_warnings:", err);
    return [];
  }
}

export async function getWarningById(
  warningId: string
): Promise<DisciplinaryWarningRow | null> {
  const rows = await sql`
    SELECT w.id, w.user_id, w.issued_by, w.report_type,
           to_char(w.period_start, 'YYYY-MM-DD') AS period_start,
           to_char(w.period_end, 'YYYY-MM-DD') AS period_end,
           w.period_label, w.strike_number, w.warning_level,
           w.letter_ref, w.letter_subject, w.letter_body,
           w.trigger_source, w.status, w.acknowledged_at,
           w.grace_expires_at, w.grace_consumed_at, w.grace_report_id,
           w.telegram_sent_at, w.telegram_error, w.created_at,
           u.full_name AS employee_name, u.email AS employee_email,
           u.department AS employee_department,
           u.company_id AS employee_company_id,
           u.telegram_chat_id AS employee_telegram_chat_id,
           ib.full_name AS issued_by_name
    FROM disciplinary_warnings w
    JOIN users u ON w.user_id = u.id
    LEFT JOIN users ib ON w.issued_by = ib.id
    WHERE w.id = ${warningId}
    LIMIT 1;
  `;
  if (rows.length === 0) return null;
  return mapWarningRow(rows[0] as Record<string, unknown>);
}

export async function buildDocxBufferForWarning(
  warning: DisciplinaryWarningRow
): Promise<Buffer> {
  const priorRows = await sql`
    SELECT period_label, created_at
    FROM disciplinary_warnings
    WHERE user_id = ${warning.user_id}
      AND status <> 'revoked'
      AND id <> ${warning.id}
      AND created_at <= ${warning.created_at}::timestamptz
    ORDER BY created_at ASC
    LIMIT 1;
  `;

  const prior = priorRows[0];
  return buildWarningLetterDocx({
    letterRef: warning.letter_ref || `YH-WL-${warning.id.slice(0, 8).toUpperCase()}`,
    issuedDateLabel: formatEthDateLabel(warning.created_at),
    employeeName:
      warning.employee_name ||
      warning.employee_email?.split("@")[0] ||
      "Staff Member",
    employeeEmail: warning.employee_email || "",
    department: warning.employee_department || "Operations",
    reportType: warning.report_type,
    periodLabel: warning.period_label,
    periodStart: warning.period_start,
    periodEnd: warning.period_end,
    strikeNumber: warning.strike_number,
    priorWarningDateLabel: prior ? formatEthDateLabel(prior.created_at) : null,
    priorWarningPeriodLabel: prior ? String(prior.period_label) : null,
    issuedByName: warning.issued_by_name,
    subject: warning.letter_subject || undefined,
    body: warning.letter_body || undefined,
  });
}

export async function deliverWarningTelegram(params: {
  warningId: string;
  portalOrigin?: string | null;
}): Promise<{ sent: boolean; error?: string }> {
  const warning = await getWarningById(params.warningId);

  if (!warning) {
    return { sent: false, error: "Warning record not found." };
  }

  const settings = warning.employee_company_id
    ? await getCompanySettings(warning.employee_company_id)
    : await getCompanySettingsForUser(warning.user_id);

  if (!settings.telegram_bot_token) {
    const errMsg = "Telegram bot token is not configured.";
    await sql`
      UPDATE disciplinary_warnings
      SET telegram_error = ${errMsg}
      WHERE id = ${warning.id};
    `;
    return { sent: false, error: errMsg };
  }

  if (!warning.employee_telegram_chat_id) {
    const errMsg = "Employee has not linked their Telegram account yet.";
    await sql`
      UPDATE disciplinary_warnings
      SET telegram_error = ${errMsg}
      WHERE id = ${warning.id};
    `;
    return { sent: false, error: errMsg };
  }

  const origin = (
    params.portalOrigin ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "https://yetaf-weekly-monthly-report.vercel.app"
  ).replace(/\/$/, "");

  const reportTitle =
    warning.report_type === "monthly"
      ? "Monthly Progress Report"
      : "Weekly Performance Report";
  const empName =
    warning.employee_name || warning.employee_email?.split("@")[0] || "Team Member";
  const warningPortalUrl = `${origin}/warnings/${warning.id}`;

  let result: { ok: boolean; error?: string };

  if (warning.warning_level === "verbal_warning") {
    const text =
      `⚠️ <b>VERBAL WARNING (1st Offense) — YETAF HOLDING</b>\n\n` +
      `Dear <b>${escapeTelegramHtml(empName)}</b>,\n` +
      `Our records show you did <b>not submit</b> your required <b>${reportTitle}</b> for <b>${escapeTelegramHtml(
        warning.period_label
      )}</b> (${escapeTelegramHtml(warning.period_start)} to ${escapeTelegramHtml(
        warning.period_end
      )}).\n\n` +
      `Please treat this notice as an official <b>1st Verbal Warning</b>.\n` +
      `Open the warning notice below and click <b>Acknowledge Receipt</b> to unlock a <b>48-hour late submission window</b> so you can submit the overdue report (it will be logged as submitted late).\n\n` +
      `<i>Important: A 2nd missed report will automatically generate and send a Formal Written Warning Letter to your personnel record.</i>`;

    result = await sendTelegramMessage({
      botToken: settings.telegram_bot_token,
      chatId: warning.employee_telegram_chat_id,
      text,
      portalHttpsUrl: warningPortalUrl,
      buttonText: "Acknowledge & Submit Late Report",
    });
  } else {
    const docxBuffer = await buildDocxBufferForWarning(warning);
    const safeRef = (
      warning.letter_ref || `YH-WL-${warning.id.slice(0, 8).toUpperCase()}`
    ).replace(/[^A-Za-z0-9-_]/g, "");
    const caption =
      `📄 <b>OFFICIAL WRITTEN WARNING LETTER (${escapeTelegramHtml(
        safeRef
      )}) — YETAF HOLDING</b>\n\n` +
      `Dear <b>${escapeTelegramHtml(empName)}</b>,\n` +
      `Because this is your <b>Strike #${warning.strike_number}</b> missed submission (<b>${reportTitle}</b> · <b>${escapeTelegramHtml(
        warning.period_label
      )}</b>), the system has automatically prepared and issued the attached <b>Formal Written Warning Letter</b>.\n\n` +
      `Please open the portal and click <b>Acknowledge Receipt</b> to unlock a <b>48-hour late submission window</b> for the overdue report.`;

    result = await sendTelegramDocument({
      botToken: settings.telegram_bot_token,
      chatId: warning.employee_telegram_chat_id,
      filename: `YETAF-Warning-Letter-${safeRef}.docx`,
      fileBuffer: docxBuffer,
      caption,
      portalHttpsUrl: warningPortalUrl,
      buttonText: "View, Acknowledge & Submit",
    });
  }

  if (result.ok) {
    await sql`
      UPDATE disciplinary_warnings
      SET telegram_sent_at = now(),
          telegram_error = NULL
      WHERE id = ${warning.id};
    `;
    return { sent: true };
  }

  const errMsg = result.error || "Failed to send Telegram warning.";
  await sql`
    UPDATE disciplinary_warnings
    SET telegram_error = ${errMsg}
    WHERE id = ${warning.id};
  `;
  return { sent: false, error: errMsg };
}

export interface IssueWarningOutcome {
  issued: boolean;
  skippedReason?: "user_not_found" | "already_submitted" | "already_warned" | "excused_leave";
  warning?: DisciplinaryWarningRow;
  telegram?: { sent: boolean; error?: string };
}

export async function issueWarningForMissedReport(params: {
  userId: string;
  reportType: ReportType;
  periodStart: string;
  periodEnd: string;
  periodLabel: string;
  issuedBy?: string | null;
  triggerSource: WarningTriggerSource;
  portalOrigin?: string | null;
}): Promise<IssueWarningOutcome> {
  const userRows = await sql`
    SELECT id, full_name, email, department,
           to_char(excused_from, 'YYYY-MM-DD') as excused_from,
           to_char(excused_until, 'YYYY-MM-DD') as excused_until
    FROM users
    WHERE id = ${params.userId}
    LIMIT 1;
  `;
  if (userRows.length === 0) {
    return { issued: false, skippedReason: "user_not_found" };
  }
  const targetUser = userRows[0];

  if (
    params.triggerSource === "auto" &&
    targetUser.excused_from &&
    targetUser.excused_until &&
    String(targetUser.excused_from) <= params.periodEnd &&
    String(targetUser.excused_until) >= params.periodStart
  ) {
    return { issued: false, skippedReason: "excused_leave" };
  }

  // Skip if user already submitted/reviewed a report overlapping this period
  const submittedRows = await sql`
    SELECT id
    FROM reports
    WHERE user_id = ${params.userId}
      AND report_type = ${params.reportType}
      AND status IN ('submitted', 'reviewed')
      AND period_start <= ${params.periodEnd}::date
      AND period_end >= ${params.periodStart}::date
    LIMIT 1;
  `;
  if (submittedRows.length > 0) {
    return { issued: false, skippedReason: "already_submitted" };
  }

  // Skip if an active/acknowledged warning already exists for this exact period
  const duplicateRows = await sql`
    SELECT id
    FROM disciplinary_warnings
    WHERE user_id = ${params.userId}
      AND report_type = ${params.reportType}
      AND period_start = ${params.periodStart}::date
      AND period_end = ${params.periodEnd}::date
      AND status <> 'revoked'
    LIMIT 1;
  `;
  if (duplicateRows.length > 0) {
    const existing = await getWarningById(String(duplicateRows[0].id));
    return {
      issued: false,
      skippedReason: "already_warned",
      warning: existing || undefined,
    };
  }

  // Count prior active warnings to determine escalation level
  const priorWarnings = await sql`
    SELECT id, period_label, created_at
    FROM disciplinary_warnings
    WHERE user_id = ${params.userId}
      AND status <> 'revoked'
    ORDER BY created_at ASC;
  `;

  const strikeNumber = priorWarnings.length + 1;
  const warningLevel: WarningLevel =
    strikeNumber === 1 ? "verbal_warning" : "written_letter";

  let issuedByName: string | null = null;
  if (params.issuedBy) {
    const issuerRows = await sql`
      SELECT full_name FROM users WHERE id = ${params.issuedBy} LIMIT 1;
    `;
    issuedByName = issuerRows[0]?.full_name ? String(issuerRows[0].full_name) : null;
  }

  let letterRef: string | null = null;
  let letterSubject: string | null = null;
  let letterBody: string | null = null;

  if (warningLevel === "written_letter") {
    const ethYear = new Intl.DateTimeFormat("en-US", {
      timeZone: ETHIOPIA_TIMEZONE,
      year: "numeric",
    }).format(new Date());
    const randSuffix = crypto.randomBytes(2).toString("hex").toUpperCase();
    letterRef = `YH-WL-${ethYear}-${String(strikeNumber).padStart(2, "0")}-${randSuffix}`;

    const firstPrior = priorWarnings[0];
    const composed = composeWarningLetterContent({
      letterRef,
      issuedDateLabel: formatEthDateLabel(),
      employeeName:
        (targetUser.full_name as string) ||
        String(targetUser.email).split("@")[0] ||
        "Staff Member",
      employeeEmail: String(targetUser.email || ""),
      department: String(targetUser.department || "Operations"),
      reportType: params.reportType,
      periodLabel: params.periodLabel,
      periodStart: params.periodStart,
      periodEnd: params.periodEnd,
      strikeNumber,
      priorWarningDateLabel: firstPrior
        ? formatEthDateLabel(firstPrior.created_at)
        : null,
      priorWarningPeriodLabel: firstPrior
        ? String(firstPrior.period_label)
        : null,
      issuedByName,
    });
    letterSubject = composed.subject;
    letterBody = composed.body;
  } else {
    const reportTitle =
      params.reportType === "monthly"
        ? "Monthly Progress Report"
        : "Weekly Performance Report";
    letterSubject = `Verbal Warning (1st Offense) — Missed ${reportTitle} (${params.periodLabel})`;
    letterBody =
      `Official 1st Verbal Warning issued via Telegram notification for non-submission of ${reportTitle} (${params.periodLabel}, ${params.periodStart} to ${params.periodEnd}). ` +
      `A subsequent missed submission will automatically escalate to a Formal Written Warning Letter.`;
  }

  const inserted = await sql`
    INSERT INTO disciplinary_warnings (
      user_id, issued_by, report_type, period_start, period_end, period_label,
      strike_number, warning_level, letter_ref, letter_subject, letter_body,
      trigger_source, status
    )
    VALUES (
      ${params.userId},
      ${params.issuedBy ?? null},
      ${params.reportType},
      ${params.periodStart}::date,
      ${params.periodEnd}::date,
      ${params.periodLabel},
      ${strikeNumber},
      ${warningLevel},
      ${letterRef},
      ${letterSubject},
      ${letterBody},
      ${params.triggerSource},
      'active'
    )
    RETURNING id;
  `;

  const warningId = String(inserted[0].id);
  const reportTitleShort =
    params.reportType === "monthly" ? "Monthly Progress Report" : "Weekly Performance Report";
  await createNotification({
    userId: params.userId,
    title:
      warningLevel === "written_letter"
        ? "Official Warning Letter Issued"
        : "Verbal Warning Issued",
    message: `Missed ${reportTitleShort} (${params.periodLabel}). Open and acknowledge receipt to unlock a 48h late submission window.`,
    href: `/warnings/${warningId}`,
    kind: "warning",
  }).catch(() => {});

  const telegram = await deliverWarningTelegram({
    warningId,
    portalOrigin: params.portalOrigin,
  });
  const saved = await getWarningById(warningId);

  return {
    issued: true,
    warning: saved || undefined,
    telegram,
  };
}

export interface EnforcementPeriodInput {
  reportType: ReportType;
  periodStart: string;
  periodEnd: string;
  periodLabel: string;
}

export interface EnforcementSummary {
  skipped: boolean;
  skipReason?: string;
  checkedPeriods: string[];
  verbalIssued: number;
  lettersIssued: number;
  alreadyWarned: number;
  telegramSent: number;
  telegramFailed: number;
  issuedWarnings: DisciplinaryWarningRow[];
}

function getPreviousClosedPeriods(todayEthYmd: string): {
  lastWeek: EnforcementPeriodInput;
  lastMonth: EnforcementPeriodInput;
  ethDayOfMonth: number;
} {
  const currentWeekStart = getWeekBounds(todayEthYmd).start;
  const [wy, wm, wd] = currentWeekStart.split("-").map(Number);
  const prevMon = new Date(Date.UTC(wy, (wm || 1) - 1, (wd || 1) - 7));
  const prevSun = new Date(prevMon);
  prevSun.setUTCDate(prevMon.getUTCDate() + 6);

  const fmt = (d: Date) =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(
      d.getUTCDate()
    ).padStart(2, "0")}`;
  const shortMonths = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  const fullMonths = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];

  const lwStart = fmt(prevMon);
  const lwEnd = fmt(prevSun);
  const lwLabel = `${shortMonths[prevMon.getUTCMonth()]} ${prevMon.getUTCDate()} – ${
    shortMonths[prevSun.getUTCMonth()]
  } ${prevSun.getUTCDate()}`;

  const [ty, tm, td] = todayEthYmd.split("-").map(Number);
  const prevMonthDt = new Date(Date.UTC(ty, (tm || 1) - 2, 1));
  const lmYm = `${prevMonthDt.getUTCFullYear()}-${String(
    prevMonthDt.getUTCMonth() + 1
  ).padStart(2, "0")}`;
  const lmBounds = getMonthBounds(lmYm);
  const lmLabel = `${fullMonths[prevMonthDt.getUTCMonth()]} ${prevMonthDt.getUTCFullYear()}`;

  return {
    lastWeek: {
      reportType: "weekly",
      periodStart: lwStart,
      periodEnd: lwEnd,
      periodLabel: lwLabel,
    },
    lastMonth: {
      reportType: "monthly",
      periodStart: lmBounds.start,
      periodEnd: lmBounds.end,
      periodLabel: lmLabel,
    },
    ethDayOfMonth: td || 1,
  };
}

export async function runComplianceEnforcement(params: {
  triggerSource: WarningTriggerSource;
  issuedBy?: string | null;
  portalOrigin?: string | null;
  targetPeriods?: EnforcementPeriodInput[];
  companyId?: string | null;
}): Promise<EnforcementSummary> {
  const companySettingsList: PortalSettingsRow[] = params.companyId
    ? [await getCompanySettings(params.companyId)]
    : await getAllActiveCompanySettings();

  let verbalIssued = 0;
  let lettersIssued = 0;
  let alreadyWarned = 0;
  let telegramSent = 0;
  let telegramFailed = 0;
  const issuedWarnings: DisciplinaryWarningRow[] = [];
  const checkedPeriodsSet = new Set<string>();
  const skipReasons: string[] = [];
  let enforcedCompanies = 0;

  for (const settings of companySettingsList) {
    const windowStatus = evaluateReportingWindow(settings);
    let periodsToCheck: EnforcementPeriodInput[] = params.targetPeriods || [];

    if (params.triggerSource === "auto" && periodsToCheck.length === 0) {
      if (!settings.auto_warn_enabled) {
        skipReasons.push(
          `${settings.company_name || "Portal"}: automatic enforcement disabled`
        );
        continue;
      }

      if (settings.window_mode === "force_open" || windowStatus.isOpen) {
        skipReasons.push(
          `${settings.company_name || "Portal"}: reporting window currently open`
        );
        continue;
      }

      const todayEthYmd = new Intl.DateTimeFormat("en-CA", {
        timeZone: ETHIOPIA_TIMEZONE,
      }).format(new Date());
      const prev = getPreviousClosedPeriods(todayEthYmd);
      periodsToCheck = [prev.lastWeek];
      if (prev.ethDayOfMonth >= 4) {
        periodsToCheck.push(prev.lastMonth);
      }
    }

    if (periodsToCheck.length === 0) continue;
    enforcedCompanies += 1;

    const employees = settings.company_id
      ? await sql`
          SELECT id
          FROM users
          WHERE role = 'employee' AND company_id = ${settings.company_id}
          ORDER BY full_name ASC;
        `
      : await sql`
          SELECT id
          FROM users
          WHERE role = 'employee'
          ORDER BY full_name ASC;
        `;

    for (const period of periodsToCheck) {
      checkedPeriodsSet.add(`${period.reportType}:${period.periodLabel}`);
      for (const emp of employees) {
        const outcome = await issueWarningForMissedReport({
          userId: String(emp.id),
          reportType: period.reportType,
          periodStart: period.periodStart,
          periodEnd: period.periodEnd,
          periodLabel: period.periodLabel,
          issuedBy: params.issuedBy ?? null,
          triggerSource: params.triggerSource,
          portalOrigin: params.portalOrigin,
        });

        if (!outcome.issued) {
          if (outcome.skippedReason === "already_warned") {
            alreadyWarned += 1;
          }
          continue;
        }

        if (outcome.warning) {
          issuedWarnings.push(outcome.warning);
          if (outcome.warning.warning_level === "verbal_warning") {
            verbalIssued += 1;
          } else {
            lettersIssued += 1;
          }
        }

        if (outcome.telegram?.sent) {
          telegramSent += 1;
        } else {
          telegramFailed += 1;
        }
      }
    }
  }

  if (enforcedCompanies === 0 && skipReasons.length > 0) {
    return {
      skipped: true,
      skipReason: skipReasons.join("; "),
      checkedPeriods: [],
      verbalIssued: 0,
      lettersIssued: 0,
      alreadyWarned: 0,
      telegramSent: 0,
      telegramFailed: 0,
      issuedWarnings: [],
    };
  }

  return {
    skipped: false,
    checkedPeriods: Array.from(checkedPeriodsSet),
    verbalIssued,
    lettersIssued,
    alreadyWarned,
    telegramSent,
    telegramFailed,
    issuedWarnings,
  };
}

/**
 * Detect acknowledged warnings whose 48-hour grace period expired without a late submission
 * and notify company admins / Direction once.
 */
export async function notifyExpiredGraceWarnings(
  portalOrigin?: string | null
): Promise<{ expiredCount: number; notifiedAdmins: number }> {
  const rows = await sql`
    SELECT w.id, w.user_id, w.report_type, w.period_label, w.grace_expires_at,
           u.full_name, u.company_id
    FROM disciplinary_warnings w
    JOIN users u ON w.user_id = u.id
    WHERE w.status = 'acknowledged'
      AND w.grace_consumed_at IS NULL
      AND w.grace_expires_at IS NOT NULL
      AND w.grace_expires_at < now()
      AND w.grace_expiry_notified_at IS NULL;
  `;

  if (rows.length === 0) return { expiredCount: 0, notifiedAdmins: 0 };

  let notifiedAdmins = 0;
  const origin = (portalOrigin || process.env.NEXT_PUBLIC_APP_URL || "https://yetaf-weekly-monthly-report.vercel.app").replace(/\/$/, "");

  for (const w of rows) {
    const wid = String(w.id);
    await sql`
      UPDATE disciplinary_warnings
      SET grace_expiry_notified_at = now()
      WHERE id = ${wid};
    `;

    const admins = await sql`
      SELECT id, telegram_chat_id
      FROM users
      WHERE role = 'super_admin' OR (role = 'admin' AND company_id = ${w.company_id});
    `;

    const settings = await getCompanySettingsForUser(String(w.user_id));
    const title = "48h Late Grace Expired Unsubmitted";
    const msg = `${w.full_name || "Employee"} failed to submit ${w.report_type} report (${w.period_label}) before the 48h grace deadline.`;

    for (const adm of admins) {
      await createNotification({
        userId: String(adm.id),
        title,
        message: msg,
        href: `/warnings/${wid}`,
        kind: "warning",
      }).catch(() => {});
      notifiedAdmins += 1;

      if (settings.telegram_bot_token && adm.telegram_chat_id) {
        await sendTelegramMessage({
          botToken: settings.telegram_bot_token,
          chatId: String(adm.telegram_chat_id),
          text: `🚨 <b>${escapeTelegramHtml(title)}</b>\n\n${escapeTelegramHtml(msg)}`,
          portalHttpsUrl: `${origin}/warnings/${wid}`,
          buttonText: "Review Warning Record",
        }).catch(() => {});
      }
    }
  }

  return { expiredCount: rows.length, notifiedAdmins };
}

/**
 * Send automated pre-deadline reminders when a company's reporting window is open
 * and closing within the next 15 hours (e.g., Sunday evening cron before Mon 04:00 AM EAT close).
 */
export async function sendPreDeadlineReminders(
  portalOrigin?: string | null
): Promise<{ companiesChecked: number; remindedUsers: number }> {
  const companySettingsList = await getAllActiveCompanySettings();
  const todayEthYmd = new Intl.DateTimeFormat("en-CA", {
    timeZone: ETHIOPIA_TIMEZONE,
  }).format(new Date());
  const weekBounds = getWeekBounds(todayEthYmd);
  const origin = (portalOrigin || process.env.NEXT_PUBLIC_APP_URL || "https://yetaf-weekly-monthly-report.vercel.app").replace(/\/$/, "");

  let companiesChecked = 0;
  let remindedUsers = 0;

  for (const settings of companySettingsList) {
    const windowStatus = evaluateReportingWindow(settings);
    if (!windowStatus.isOpen || windowStatus.minutesUntilChange > 15 * 60) {
      continue;
    }
    companiesChecked += 1;

    const employees = settings.company_id
      ? await sql`
          SELECT id, full_name, telegram_chat_id,
                 to_char(excused_from, 'YYYY-MM-DD') as excused_from,
                 to_char(excused_until, 'YYYY-MM-DD') as excused_until
          FROM users
          WHERE role = 'employee' AND company_id = ${settings.company_id};
        `
      : await sql`
          SELECT id, full_name, telegram_chat_id,
                 to_char(excused_from, 'YYYY-MM-DD') as excused_from,
                 to_char(excused_until, 'YYYY-MM-DD') as excused_until
          FROM users
          WHERE role = 'employee';
        `;

    const submitted = await sql`
      SELECT DISTINCT user_id
      FROM reports
      WHERE report_type = 'weekly'
        AND status IN ('submitted', 'reviewed')
        AND period_start <= ${weekBounds.end}::date
        AND period_end >= ${weekBounds.start}::date;
    `;
    const submittedSet = new Set(submitted.map((r) => String(r.user_id)));

    for (const emp of employees) {
      const uid = String(emp.id);
      if (submittedSet.has(uid)) continue;
      if (
        emp.excused_from &&
        emp.excused_until &&
        String(emp.excused_from) <= weekBounds.end &&
        String(emp.excused_until) >= weekBounds.start
      ) {
        continue;
      }

      remindedUsers += 1;
      await createNotification({
        userId: uid,
        title: "Reporting Window Closing Soon",
        message: `Weekly report (${weekBounds.start} to ${weekBounds.end}) closes soon (${windowStatus.countdownLabel}).`,
        href: "/reports/new/weekly",
        kind: "warning",
      }).catch(() => {});

      if (settings.telegram_bot_token && emp.telegram_chat_id) {
        const text =
          `⏰ <b>Pre-Deadline Reminder — YETAF HOLDING</b>\n\n` +
          `Hello <b>${escapeTelegramHtml(emp.full_name)}</b>,\n` +
          `The weekly reporting window closes soon (<b>${escapeTelegramHtml(windowStatus.countdownLabel)}</b>).\n` +
          `Please submit your Weekly Performance Report (${escapeTelegramHtml(weekBounds.start)} – ${escapeTelegramHtml(weekBounds.end)}) before lock.`;

        await sendTelegramMessage({
          botToken: settings.telegram_bot_token,
          chatId: String(emp.telegram_chat_id),
          text,
          portalHttpsUrl: `${origin}/reports/new/weekly`,
          buttonText: "Submit Weekly Report",
        }).catch(() => {});
      }
    }
  }

  return { companiesChecked, remindedUsers };
}

/**
 * Purge stale sessions, expired rate-limit entries, and old read notifications.
 */
export async function cleanupStalePortalData(): Promise<void> {
  await Promise.allSettled([
    sql`DELETE FROM sessions WHERE expires_at < now() - interval '1 day';`,
    sql`DELETE FROM rate_limit_entries WHERE reset_at < now() - interval '1 hour';`,
    sql`DELETE FROM notifications WHERE read_at IS NOT NULL AND read_at < now() - interval '90 days';`,
  ]);
}

