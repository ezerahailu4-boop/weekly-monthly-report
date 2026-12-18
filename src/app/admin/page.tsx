import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getPortalSettings, getCompanySettings } from "@/lib/portalSettings";
import { getWarningsList } from "@/lib/warnings";
import { ETHIOPIA_TIMEZONE, getCurrentWindowCycleBounds } from "@/lib/windowSchedule";
import { getWeekBounds, getMonthBounds } from "@/lib/compliancePeriods";
import { AdminUserManagement, type CompanyOption, type TeamMember } from "@/components/AdminUserManagement";
import { AdminCompanies } from "@/components/AdminCompanies";
import { AdminPasswordResets } from "@/components/AdminPasswordResets";
import { AdminAuditLog } from "@/components/AdminAuditLog";
import { OverdueAlertsPanel, type OverdueEntry } from "@/components/OverdueAlertsPanel";
import { AdminWindowSettings } from "@/components/AdminWindowSettings";
import { AdminGovernanceControls } from "@/components/AdminGovernanceControls";
import { AdminAnalytics } from "@/components/AdminAnalytics";
import { DashboardReportsTable } from "@/components/DashboardReportsTable";
import {
  StaffSubmissionTracker,
  type StaffTaskCounts,
} from "@/components/StaffSubmissionTracker";
import { TaskWorkspace, type AssignableUser } from "@/components/TaskWorkspace";
import { AppShell } from "@/components/AppShell";
import {
  IconAlertCircle,
  IconBarChart,
  IconBuilding,
  IconCheckSquare,
  IconCrown,
  IconFileText,
  IconKey,
  IconShield,
  IconSliders,
  IconUser,
} from "@/components/Icons";
import type { ReportRow } from "@/types/report";
import type { TaskRow } from "@/types/task";
import { mapTaskRow } from "@/lib/taskQueries";
import { StatCard } from "@/components/StatCard";

export const dynamic = "force-dynamic";

function maskToken(token: string | null): string | null {
  if (!token) return null;
  if (token.length <= 12) return "••••••••";
  return `${token.slice(0, 6)}••••••${token.slice(-4)}`;
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    company_id?: string;
  }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const isSuperAdmin = user.role === "super_admin";
  const isAdmin = user.role === "admin";
  if (!isAdmin && !isSuperAdmin) redirect("/dashboard");

  const params = await searchParams;
  const activeTab =
    params.tab === "team" ||
    params.tab === "reports" ||
    params.tab === "tasks" ||
    params.tab === "settings" ||
    params.tab === "analytics" ||
    params.tab === "password-resets" ||
    params.tab === "audit" ||
    params.tab === "companies"
      ? params.tab
      : "analytics";

  // UUID validation regex (8-4-4-4-12 hex chars).
  const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function safeCompanyId(value: string | undefined): string | null {
    if (!value || value.trim() === "") return null;
    if (!UUID_REGEX.test(value.trim())) return null;
    return value.trim();
  }

  // Super admin defaults to All companies (null) unless an explicit valid company_id is selected;
  // regular admins are always scoped to their assigned company.
  const selectedCompanyId = isSuperAdmin
    ? safeCompanyId(params.company_id)
    : (user.company_id ?? null);

  const companyQuery =
    isSuperAdmin && selectedCompanyId ? `&company_id=${selectedCompanyId}` : "";
  const tabHref = (tab: string) => `/admin?tab=${tab}${companyQuery}`;

  // Super admins can assign any active company; admins can see their own company assignment.
  const companyRows =
    isSuperAdmin
      ? await sql`
          SELECT id, name, slug, logo_url, is_active FROM companies ORDER BY name;
        `
      : user.company_id
        ? await sql`
            SELECT id, name, slug, logo_url, is_active FROM companies WHERE id = ${user.company_id};
          `
        : [];

  // Query team members, reports, tasks, settings, and warnings in parallel from Neon
  const [teamRows, reportRows, taskRows, planRows, settings, allWarnings] = await Promise.all([
    sql`
      SELECT u.id, u.email, u.full_name, u.department, u.role,
             u.telegram_chat_id, u.telegram_username, u.created_at, u.company_id,
             to_char(u.excused_from, 'YYYY-MM-DD') as excused_from,
             to_char(u.excused_until, 'YYYY-MM-DD') as excused_until,
             u.excused_reason,
             c.name AS company_name, c.logo_url AS company_logo_url
      FROM users u LEFT JOIN companies c ON c.id = u.company_id
      WHERE (${selectedCompanyId}::uuid IS NULL OR u.company_id = ${selectedCompanyId}::uuid)
        AND (${isSuperAdmin}::boolean OR u.company_id = ${user.company_id}::uuid)
      ORDER BY created_at DESC;
    `,
    sql`
      SELECT r.id, r.user_id, r.company_id, c.name AS company_name, r.report_type,
             to_char(r.period_start, 'YYYY-MM-DD') as period_start,
             to_char(r.period_end, 'YYYY-MM-DD') as period_end,
             r.status, r.data, r.is_late, r.submitted_at, r.late_warning_id, r.late_period_label,
             r.review_notes, r.reviewed_by, r.reviewed_at,
             r.created_at, r.updated_at,
             u.full_name as author_name, u.department as author_department, u.email as author_email,
             rev.full_name as reviewer_name
      FROM reports r
      LEFT JOIN users u ON r.user_id = u.id
      LEFT JOIN users rev ON r.reviewed_by = rev.id
      LEFT JOIN companies c ON r.company_id = c.id
      WHERE (
        (${isSuperAdmin}::boolean AND (${selectedCompanyId}::uuid IS NULL OR r.company_id = ${selectedCompanyId}::uuid))
        OR (NOT ${isSuperAdmin}::boolean)
      )
      ORDER BY r.created_at DESC;
    `,
    sql`
      SELECT t.id, t.title, t.description, t.assigned_to, t.assigned_by, t.directive_id,
             t.status, t.priority, t.progress, t.blocked_reason,
             to_char(t.due_date, 'YYYY-MM-DD') as due_date,
             t.completion_note, t.completed_at, t.telegram_notified_at, t.telegram_error,
             t.created_at, t.updated_at,
             u.full_name as assignee_name, u.email as assignee_email,
             u.department as assignee_department, u.telegram_chat_id as assignee_telegram_chat_id,
             ab.full_name as assigned_by_name,
             (SELECT COUNT(*)::int FROM task_comments tc WHERE tc.task_id = t.id) as comment_count
      FROM tasks t
      JOIN users u ON t.assigned_to = u.id
      LEFT JOIN users ab ON t.assigned_by = ab.id
      WHERE (
        (${isSuperAdmin}::boolean AND (${selectedCompanyId}::uuid IS NULL OR u.company_id = ${selectedCompanyId}::uuid))
        OR (NOT ${isSuperAdmin}::boolean AND u.company_id = ${user.company_id}::uuid)
      )
      ORDER BY
        CASE WHEN t.status = 'completed' THEN 1 ELSE 0 END ASC,
        t.due_date ASC NULLS LAST,
        t.created_at DESC;
    `,
    sql`
      SELECT p.id, p.reference_code, p.title, p.department, p.status,
             p.period_start, p.period_end, p.summary, p.objectives
      FROM action_plans p
      JOIN users u ON u.id = p.user_id
      WHERE (
        (${isSuperAdmin}::boolean AND (${selectedCompanyId}::uuid IS NULL OR u.company_id = ${selectedCompanyId}::uuid))
        OR (NOT ${isSuperAdmin}::boolean AND u.company_id = ${user.company_id}::uuid)
      )
      ORDER BY p.created_at DESC;
    `,
    selectedCompanyId ? getCompanySettings(selectedCompanyId) : getPortalSettings(),
    getWarningsList(),
  ]);

  const allReports: ReportRow[] = reportRows.map((r) => ({
    id: r.id,
    user_id: r.user_id,
    company_id: r.company_id,
    company_name: r.company_name,
    report_type: r.report_type,
    period_start: r.period_start,
    period_end: r.period_end,
    status: r.status,
    data: r.data,
    is_late: Boolean(r.is_late),
    submitted_at: r.submitted_at
      ? typeof r.submitted_at === "string"
        ? r.submitted_at
        : r.submitted_at.toISOString()
      : null,
    late_warning_id: r.late_warning_id ?? null,
    late_period_label: r.late_period_label ?? null,
    created_at:
      typeof r.created_at === "string" ? r.created_at : r.created_at.toISOString(),
    updated_at:
      typeof r.updated_at === "string" ? r.updated_at : r.updated_at.toISOString(),
    author_name: r.author_name,
    author_department: r.author_department,
    author_email: r.author_email,
    review_notes: r.review_notes,
    reviewed_by: r.reviewed_by,
    reviewed_at: r.reviewed_at
      ? typeof r.reviewed_at === "string"
        ? r.reviewed_at
        : r.reviewed_at.toISOString()
      : null,
    reviewer_name: r.reviewer_name,
    profiles: {
      full_name: r.author_name,
      department: r.author_department,
    },
  }));

  const teamList: TeamMember[] = teamRows.map((t) => ({
    id: t.id,
    email: t.email,
    full_name: t.full_name,
    department: t.department,
    role: t.role as "employee" | "admin" | "super_admin",
    telegram_chat_id: t.telegram_chat_id ?? null,
    telegram_username: t.telegram_username ?? null,
    company_id: t.company_id ?? null,
    company_name: t.company_name ?? null,
    company_logo_url: t.company_logo_url ?? null,
    excused_from: t.excused_from ?? null,
    excused_until: t.excused_until ?? null,
    excused_reason: t.excused_reason ?? null,
    created_at:
      typeof t.created_at === "string" ? t.created_at : t.created_at.toISOString(),
  }));

  const assignableUsers: AssignableUser[] = teamRows.map((t) => ({
    id: t.id,
    full_name: t.full_name,
    email: t.email,
    department: t.department,
    role: t.role,
    telegram_chat_id: t.telegram_chat_id ?? null,
  }));

  const allTasks: TaskRow[] = taskRows.map((t) => mapTaskRow(t as Record<string, unknown>));

  const todayEthDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: ETHIOPIA_TIMEZONE,
  }).format(new Date());

  // Compute overdue staff for current week (including open window cycle) + month
  const currentWeekBounds = getWeekBounds(todayEthDate);
  const currentMonthBounds = getMonthBounds(todayEthDate.slice(0, 7));
  const currentWeekCycle = getCurrentWindowCycleBounds(settings);
  const cycleStartMs = new Date(currentWeekCycle.startIso).getTime();
  const cycleEndMs = new Date(currentWeekCycle.endIso).getTime();
  const submittedSet = new Set(
    allReports
      .filter((r) => r.status === "submitted" || r.status === "reviewed")
      .filter((r) => {
        if (r.report_type === "weekly") {
          if (
            r.period_start <= currentWeekBounds.end &&
            r.period_end >= currentWeekBounds.start
          ) {
            return true;
          }
          const tsMs = new Date(r.submitted_at || r.created_at).getTime();
          return Number.isFinite(tsMs) && tsMs >= cycleStartMs && tsMs <= cycleEndMs;
        }
        return (
          r.report_type === "monthly" &&
          r.period_start <= currentMonthBounds.end &&
          r.period_end >= currentMonthBounds.start
        );
      })
      .map((r) => `${r.user_id}:${r.report_type}`)
  );
  const overdueList: OverdueEntry[] = teamList
    .filter((m) => m.role === "employee")
    .map((m) => {
      const excusedWeekly =
        Boolean(m.excused_from && m.excused_until) &&
        String(m.excused_from) <= currentWeekBounds.end &&
        String(m.excused_until) >= currentWeekBounds.start;
      const excusedMonthly =
        Boolean(m.excused_from && m.excused_until) &&
        String(m.excused_from) <= currentMonthBounds.end &&
        String(m.excused_until) >= currentMonthBounds.start;
      return {
        id: m.id,
        full_name: m.full_name ?? m.email ?? "",
        email: m.email ?? "",
        department: m.department ?? null,
        telegram_chat_id: m.telegram_chat_id ?? null,
        missingWeekly: !submittedSet.has(`${m.id}:weekly`) && !excusedWeekly,
        missingMonthly: !submittedSet.has(`${m.id}:monthly`) && !excusedMonthly,
      };
    })
    .filter((e) => e.missingWeekly || e.missingMonthly);

  const taskStats: Record<string, StaffTaskCounts> = {};
  for (const t of allTasks) {
    if (!taskStats[t.assigned_to]) {
      taskStats[t.assigned_to] = { pending: 0, completed: 0 };
    }
    if (t.status === "completed") {
      taskStats[t.assigned_to].completed += 1;
    } else {
      taskStats[t.assigned_to].pending += 1;
    }
  }

  return (
    <AppShell
      user={user}
      title={isSuperAdmin ? "Direction Governance Console" : "Admin Console"}
      subtitle="RBAC, SLA Timers, Letterhead, ERP & Schedule"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-8">
        {/* Header */}
        <div className="flex flex-col gap-3 border-b border-border pb-6">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {isSuperAdmin ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-950 px-2.5 py-0.5 text-[11px] font-bold text-amber-300 ring-1 ring-amber-500/30">
                <IconCrown size={12} className="text-amber-400" />
                Office of Direction &amp; Board
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-bold text-primary-foreground">
                <IconShield size={12} />
                Executive Administration
              </span>
            )}
            <span>&middot;</span>
            <span>Directive Follow-up Governance, SLA &amp; ERP Control</span>
          </div>

          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            {isSuperAdmin
              ? "Direction Governance Console"
              : "Administrator Governance Console"}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-3xl">
            {isSuperAdmin
              ? "Oversee user RBAC accounts, configure directive SLA countdowns, official company letterhead, ERP REST API keys, and reporting windows."
              : "Manage staff accounts, configure SLA response timers, official letterhead templates, Telegram alerts, and review submissions."}
          </p>

          <a href="/api/admin/backup" className="inline-flex w-fit items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground shadow-2xs transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <IconFileText size={14} /> Download data backup
          </a>

          {isSuperAdmin && (
            <form action="/admin" method="get" className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5">
              <input type="hidden" name="tab" value={activeTab} />
              <label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Manage company
              </label>
              <select
                key={selectedCompanyId ?? "all"}
                name="company_id"
                defaultValue={selectedCompanyId || ""}
                className="rounded-lg border border-border bg-muted/30 px-3 py-1.5 text-xs font-medium text-foreground outline-none focus:border-accent focus:ring-1 focus:ring-accent"
              >
                <option value="">All companies ({companyRows.length})</option>
                {companyRows.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.slug}) {c.is_active ? "" : " · inactive"}
                  </option>
                ))}
              </select>
              <button type="submit" className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90">Apply</button>
            </form>
          )}

          {/* Segmented Tab Control */}
          <div className="mt-6 flex flex-wrap items-center gap-1 rounded-xl bg-muted p-1 text-muted-foreground text-xs w-fit border border-border">
            <Link
              href={tabHref("team")}
              className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 font-semibold transition-all ${
                activeTab === "team"
                  ? "bg-card text-foreground shadow-2xs"
                  : "hover:text-foreground"
              }`}
            >
              <IconUser size={14} />
              <span>Users ({teamList.length})</span>
            </Link>

            <Link
              href={tabHref("tasks")}
              className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 font-semibold transition-all ${
                activeTab === "tasks"
                  ? "bg-card text-foreground shadow-2xs"
                  : "hover:text-foreground"
              }`}
            >
              <IconCheckSquare size={14} />
              <span>Tasks ({allTasks.length})</span>
            </Link>

            <Link
              href={tabHref("settings")}
              className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 font-semibold transition-all ${
                activeTab === "settings"
                  ? "bg-card text-foreground shadow-2xs"
                  : "hover:text-foreground"
              }`}
            >
              <IconSliders size={14} />
              <span>SLA, Letterhead &amp; ERP</span>
            </Link>

            <Link
              href={tabHref("reports")}
              className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 font-semibold transition-all ${
                activeTab === "reports"
                  ? "bg-card text-foreground shadow-2xs"
                  : "hover:text-foreground"
              }`}
            >
              <IconFileText size={14} />
              <span>Reports ({allReports.length})</span>
            </Link>

            {isSuperAdmin && (
              <Link
                href={tabHref("companies")}
                className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 font-semibold transition-all ${
                  activeTab === "companies"
                    ? "bg-card text-foreground shadow-2xs"
                    : "hover:text-foreground"
                }`}
              >
                <IconBuilding size={14} />
                <span>Companies</span>
              </Link>
            )}

            <Link
              href={tabHref("analytics")}
              className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 font-semibold transition-all ${
                activeTab === "analytics"
                  ? "bg-card text-foreground shadow-2xs"
                  : "hover:text-foreground"
              }`}
            >
              <IconBarChart size={14} />
              <span>Overview</span>
            </Link>

            <Link
              href={tabHref("password-resets")}
              className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 font-semibold transition-all ${
                activeTab === "password-resets"
                  ? "bg-card text-foreground shadow-2xs"
                  : "hover:text-foreground"
              }`}
            >
              <IconKey size={14} />
              <span>Password Resets</span>
            </Link>

            <Link
              href={tabHref("audit")}
              className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 font-semibold transition-all ${
                activeTab === "audit"
                  ? "bg-card text-foreground shadow-2xs"
                  : "hover:text-foreground"
              }`}
            >
              <IconShield size={14} />
              <span>Audit Log</span>
            </Link>
          </div>
        </div>

          {/* Admin Overview Stats */}
          <div className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-4">
            <StatCard
              title="Team Members"
              value={teamList.length}
              caption={`${teamList.filter((m) => m.role === "employee").length} staff · ${teamList.filter((m) => m.role === "admin").length} admins`}
              icon={
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand/10 text-brand">
                  <IconUser size={16} />
                </div>
              }
            />
            <StatCard
              title="Total Reports"
              value={allReports.length}
              caption={`${allReports.filter((r) => r.status === "submitted").length} pending review · ${allReports.filter((r) => r.status === "reviewed").length} reviewed`}
              icon={
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent/10 text-accent">
                  <IconFileText size={16} />
                </div>
              }
            />
            <StatCard
              title="Open Tasks"
              value={allTasks.filter((t) => t.status !== "completed").length}
              caption={`${allTasks.filter((t) => t.status === "completed").length} completed · ${overdueList.length} overdue staff`}
              icon={
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-brand">
                  <IconCheckSquare size={16} />
                </div>
              }
            />
            <StatCard
              title="Active Warnings"
              value={allWarnings.length}
              caption="Disciplinary & compliance alerts"
              icon={
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
                  <IconAlertCircle size={16} />
                </div>
              }
            />
          </div>

        {/* Tab Content */}
        {activeTab === "team" && (
          <AdminUserManagement
            initialTeam={teamList}
            currentUserRole={user.role}
            companies={companyRows as CompanyOption[]}
          />
        )}

        {activeTab === "tasks" && (
          <TaskWorkspace
            initialTasks={allTasks}
            users={assignableUsers}
            currentUserId={user.id}
            isPrivileged={true}
            todayEthDate={todayEthDate}
            showTelegramCard={false}
          />
        )}

        {activeTab === "settings" && (
          <div>
            <AdminWindowSettings
              key={`win-${selectedCompanyId ?? "all"}`}
              initialConfig={{
                window_mode: settings.window_mode,
                open_day: settings.open_day,
                open_time: settings.open_time,
                close_day: settings.close_day,
                close_time: settings.close_time,
                timezone: settings.timezone,
              }}
              initialAutoWarnEnabled={settings.auto_warn_enabled}
              initialTelegram={{
                configured: !!settings.telegram_bot_token,
                botUsername: settings.telegram_bot_username,
                maskedToken: maskToken(settings.telegram_bot_token),
                envOverride: !!process.env.TELEGRAM_BOT_TOKEN,
              }}
              companyId={selectedCompanyId}
              companyName={
                selectedCompanyId
                  ? (companyRows.find((c) => c.id === selectedCompanyId)?.name as string | undefined) || null
                  : null
              }
              isSuperAdmin={isSuperAdmin}
            />
            <AdminGovernanceControls
              key={`gov-${selectedCompanyId ?? "all"}`}
              initialSlaDays={settings.sla_response_days}
              initialSystemName={settings.system_name}
              initialLetterhead={settings.letterhead_config}
              initialErpConfigured={!!settings.erp_api_key}
              initialErpMaskedKey={maskToken(settings.erp_api_key)}
              companyId={selectedCompanyId}
            />
          </div>
        )}

        {activeTab === "analytics" && (
          <AdminAnalytics
            reports={allReports}
            tasks={allTasks}
            plans={planRows.map((p) => ({
              id: String(p.id),
              reference_code: String(p.reference_code ?? ""),
              title: String(p.title ?? ""),
              department: String(p.department ?? ""),
              status: String(p.status ?? "draft"),
              period_start: String(p.period_start ?? ""),
              period_end: String(p.period_end ?? ""),
              summary: p.summary ? String(p.summary) : null,
              objectives: Array.isArray(p.objectives) ? (p.objectives as { activity?: string; status?: string; progress?: number }[]) : [],
            }))}
            staffList={teamList.map((m) => ({
              id: m.id,
              full_name: m.full_name ?? "",
              department: m.department ?? "",
              role: m.role,
            }))}
          />
        )}

        {activeTab === "password-resets" && (
          <AdminPasswordResets />
        )}

        {activeTab === "audit" && (
          <AdminAuditLog />
        )}

        {activeTab === "companies" && (
          <AdminCompanies />
        )}

        {activeTab === "reports" && (
          <div className="space-y-6">
            <OverdueAlertsPanel
              initialOverdue={overdueList}
              telegramConfigured={!!settings.telegram_bot_token}
              weekLabel={`${currentWeekCycle.startYmd} – ${currentWeekCycle.endYmd}`}
              monthLabel={currentMonthBounds.start.slice(0, 7)}
            />

            <StaffSubmissionTracker
              staffList={teamList.map((m) => ({
                id: m.id,
                full_name: m.full_name,
                email: m.email || "",
                department: m.department,
                role: m.role,
                telegram_chat_id: m.telegram_chat_id ?? null,
              }))}
              reports={allReports}
              taskStats={taskStats}
              todayEthYmd={todayEthDate}
              nowIso={new Date().toISOString()}
              windowConfig={{
                window_mode: settings.window_mode,
                open_day: settings.open_day,
                open_time: settings.open_time,
                close_day: settings.close_day,
                close_time: settings.close_time,
                timezone: settings.timezone,
              }}
              telegramBotConfigured={!!settings.telegram_bot_token}
              initialWarnings={allWarnings}
            />

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                  <IconFileText size={18} className="text-muted-foreground" />
                  <span>All Group Submissions &amp; Reports</span>
                </h2>
                <span className="text-xs text-muted-foreground font-mono tabular-nums">
                  {allReports.length} records available
                </span>
              </div>

              <DashboardReportsTable
                initialReports={allReports}
                showAuthor={true}
                isPrivileged={true}
              />
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
