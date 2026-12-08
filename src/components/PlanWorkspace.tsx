"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  IconArrowRight,
  IconBuilding,
  IconCalendar,
  IconCheckCircle,
  IconClock,
  IconCompass,
  IconDownload,
  IconFileText,
  IconPaperclip,
  IconPlus,
  IconSearch,
  IconSend,
  IconTarget,
  IconTrash,
  IconUpload,
  IconX,
} from "./Icons";
import {
  emptyActionPlanObjective,
  type ActionPlanObjective,
  type ActionPlanRow,
  type ActionPlanStatus,
} from "@/types/plan";
import {
  createEmptyPlanGroup,
  groupsToObjectives,
  validatePlanningGroups,
  type PlanningGroup,
} from "@/lib/planGroups";
import type { DataEntryMode, FileAttachmentMeta } from "@/types/directive";
import {
  Button,
  EmptyState,
  TablePagination,
} from "./ui";

const PLAN_STATUS_STYLE: Record<ActionPlanStatus, string> = {
  draft: "bg-muted text-muted-foreground border-border",
  submitted: "bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/25",
  approved: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
  revision_requested: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25",
  completed: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25",
};

const PLAN_STATUS_LABEL: Record<ActionPlanStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  approved: "Approved",
  revision_requested: "Revision Requested",
  completed: "Completed",
};

export interface DirectiveOption {
  id: string;
  reference_code: string;
  title: string;
}

export function PlanWorkspace({
  initialPlans,
  directives,
  defaultDepartment,
  todayYmd,
  preselectedDirectiveId,
}: {
  initialPlans: ActionPlanRow[];
  directives: DirectiveOption[];
  defaultDepartment: string;
  todayYmd: string;
  preselectedDirectiveId?: string;
}) {
  const router = useRouter();
  const [plans, setPlans] = useState<ActionPlanRow[]>(initialPlans);
  const [statusFilter, setStatusFilter] = useState<"all" | ActionPlanStatus>("all");
  const [search, setSearch] = useState("");
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Modal state
  const [showModal, setShowModal] = useState(Boolean(preselectedDirectiveId));
  const [entryMode, setEntryMode] = useState<DataEntryMode>("form");
  const [title, setTitle] = useState("");
  const [department, setDepartment] = useState(defaultDepartment || "Operations & Logistics");
  const [directiveId, setDirectiveId] = useState(preselectedDirectiveId || "");
  const [periodStart, setPeriodStart] = useState(todayYmd);
  const [periodEnd, setPeriodEnd] = useState(todayYmd);
  const [summary, setSummary] = useState("");
  const [groups, setGroups] = useState<PlanningGroup[]>(() => [
    createEmptyPlanGroup({ rowCount: 3 }),
  ]);
  const [showExtendedFields, setShowExtendedFields] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<FileAttachmentMeta[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return plans.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.reference_code.toLowerCase().includes(q) ||
        p.department.toLowerCase().includes(q) ||
        (p.author_name || "").toLowerCase().includes(q)
      );
    });
  }, [plans, statusFilter, search]);

  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginatedPlans = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, currentPage, pageSize]);

  function resetModal() {
    setShowModal(false);
    setEntryMode("form");
    setTitle("");
    setDirectiveId("");
    setPeriodStart(todayYmd);
    setPeriodEnd(todayYmd);
    setSummary("");
    setGroups([createEmptyPlanGroup({ rowCount: 3 })]);
    setShowExtendedFields(false);
    setModalError(null);
    setAttachments([]);
  }

  function loadDemoPlan() {
    setEntryMode("form");
    setTitle("Quarterly Service Reliability & Cost Optimization Plan");
    setDepartment(defaultDepartment || "Operations & Logistics");
    setPeriodStart(todayYmd);
    setPeriodEnd(todayYmd);
    setSummary("Improve service reliability and cost discipline across fleet maintenance, incident SLA resolution, and preventive spare-parts planning.");
    setModalError(null);
    setGroups([
      createEmptyPlanGroup({
        objectiveName: "Improve operational service reliability and fleet availability.",
        goalName: "Achieve at least 95% on-schedule maintenance and resolve 90% of incidents within SLA.",
        rows: [
          { ...emptyActionPlanObjective(), activity: "Complete preventive maintenance checks across active fleet", baseline: "78% on-time", kpi: "% of scheduled checks completed on time", target: "95%", owner: "Fleet Lead", targetDate: todayYmd, progress: 35, status: "in_progress" },
          { ...emptyActionPlanObjective(), activity: "Resolve dispatch & workshop service incidents within 24h SLA", baseline: "72% within SLA", kpi: "SLA resolution rate", target: "90%", owner: "Service Desk", targetDate: todayYmd, progress: 0, status: "not_started" },
        ],
      }),
      createEmptyPlanGroup({
        objectiveName: "Reduce unplanned fuel and spare-parts expenditure.",
        goalName: "Cut emergency procurement spend by 15% over the planning period.",
        rows: [
          { ...emptyActionPlanObjective(), activity: "Establish minimum reorder buffer for top 20 wear parts", baseline: "Ad-hoc ordering", kpi: "Stockout incidents per month", target: "0 stockouts", owner: "Procurement", targetDate: todayYmd, progress: 0, status: "not_started" },
          { ...emptyActionPlanObjective(), activity: "Audit weekly fuel log variance by route", baseline: "4% variance", kpi: "Fuel variance %", target: "< 1.5%", owner: "Operations Control", targetDate: todayYmd, progress: 0, status: "not_started" },
        ],
      }),
    ]);
    setAttachments([]);
  }

  function addGroup() {
    setGroups((prev) => [...prev, createEmptyPlanGroup({ rowCount: 2 })]);
  }

  function removeGroup(groupId: string) {
    setGroups((prev) => (prev.length <= 1 ? prev : prev.filter((g) => g.id !== groupId)));
  }

  function updateGroupMeta(groupId: string, field: "objectiveName" | "goalName", value: string) {
    setGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, [field]: value } : g))
    );
  }

  function addActivityRow(groupId: string, count = 1) {
    setGroups((prev) =>
      prev.map((g) =>
        g.id === groupId
          ? {
              ...g,
              rows: [
                ...g.rows,
                ...Array.from({ length: count }, () => emptyActionPlanObjective()),
              ],
            }
          : g
      )
    );
  }

  function removeActivityRow(groupId: string, rowIdx: number) {
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId || g.rows.length <= 1) return g;
        return { ...g, rows: g.rows.filter((_, idx) => idx !== rowIdx) };
      })
    );
  }

  function updateGroupRow(
    groupId: string,
    rowIdx: number,
    field: keyof ActionPlanObjective,
    value: string | number
  ) {
    setGroups((prev) =>
      prev.map((g) =>
        g.id === groupId
          ? {
              ...g,
              rows: g.rows.map((row, idx) =>
                idx === rowIdx ? { ...row, [field]: value } : row
              ),
            }
          : g
      )
    );
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setBanner(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/uploads", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setBanner({ type: "err", text: data.error || "File upload failed." });
      } else {
        setAttachments((prev) => [...prev, data.file]);
      }
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleSubmitPlan(status: "draft" | "submitted") {
    setModalError(null);
    if (!title.trim()) {
      setModalError("Action plan title is required.");
      return;
    }
    if (entryMode === "form") {
      const validationErr = validatePlanningGroups(groups);
      if (validationErr) {
        setModalError(validationErr);
        return;
      }
    }
    const flattenedObjectives = groupsToObjectives(groups);
    if (entryMode === "upload" && attachments.length === 0 && flattenedObjectives.length === 0) {
      setModalError("Upload a plan file or add at least one planned activity.");
      return;
    }
    setSaving(true);
    setBanner(null);
    try {
      const res = await fetch("/api/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          department,
          directive_id: directiveId || null,
          period_start: periodStart,
          period_end: periodEnd,
          entry_mode: entryMode,
          summary,
          objectives: flattenedObjectives,
          attachments,
          status,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setModalError(data.error || "Could not submit action plan.");
      } else {
        setPlans((prev) => [data.plan, ...prev]);
        resetModal();
        setBanner({
          type: "ok",
          text:
            status === "draft"
              ? `Saved draft action plan ${data.plan.reference_code}.`
              : `Submitted action plan ${data.plan.reference_code} for Direction review!`,
        });
        router.refresh();
      }
    } catch (error) {
      setModalError(
        error instanceof Error ? error.message : "Could not submit action plan. Please try again."
      );
    } finally {
      setSaving(false);
    }
  }

  const submittedCount = plans.filter((p) => p.status === "submitted").length;
  const approvedCount = plans.filter(
    (p) => p.status === "approved" || p.status === "completed"
  ).length;
  const revisionCount = plans.filter((p) => p.status === "revision_requested").length;

  return (
    <div className="space-y-6">
      {banner && (
        <div
          className={`rounded-xl border p-4 text-xs font-medium flex items-center justify-between gap-2 ${
            banner.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-brand"
              : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer">
            <IconX size={14} />
          </button>
        </div>
      )}

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Total Plans
          </span>
          <p className="font-display text-2xl sm:text-3xl font-bold text-foreground mt-2 tabular-nums">
            {plans.length}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Awaiting Review
          </span>
          <p className="font-display text-2xl sm:text-3xl font-bold text-amber-700 dark:text-amber-300 mt-2 tabular-nums">
            {submittedCount}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Approved / Done
          </span>
          <p className="font-display text-2xl sm:text-3xl font-bold text-emerald-700 dark:text-emerald-300 mt-2 tabular-nums">
            {approvedCount}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Revision Needed
          </span>
          <p className="font-display text-2xl sm:text-3xl font-bold text-rose-700 dark:text-rose-300 mt-2 tabular-nums">
            {revisionCount}
          </p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <IconSearch
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="text"
              placeholder="Search plans, reference code, department..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-border bg-card py-2 pl-9 pr-3 text-xs text-foreground focus:border-accent focus:outline-none"
            />
          </div>

          <div className="inline-flex h-9 items-center rounded-lg bg-muted p-1 text-xs border border-border/60">
            {(["all", "submitted", "approved", "revision_requested", "draft"] as const).map(
              (s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`rounded-md px-2.5 py-1 font-semibold transition-all cursor-pointer ${
                    statusFilter === s
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {s === "all" ? "All" : PLAN_STATUS_LABEL[s]}
                </button>
              )
            )}
          </div>
        </div>

        <Button
          variant="brand"
          size="sm"
          leftIcon={<IconPlus size={14} />}
          onClick={() => setShowModal(true)}
        >
          Submit Action Plan
        </Button>
      </div>

      {/* Plan Cards */}
      {filtered.length === 0 ? (
        <EmptyState
          title="No action plans submitted yet"
          description="Submit structured ERP-style action plans with milestones and KPIs or upload an official plan document directly."
          actionLabel="Submit Action Plan"
          onAction={() => setShowModal(true)}
        />
      ) : (
        <div className="space-y-3">
          {paginatedPlans.map((plan) => {
            const objs = Array.isArray(plan.objectives) ? plan.objectives : [];
            const avgProgress =
              objs.length > 0
                ? Math.round(
                    objs.reduce((sum, o) => sum + Number(o.progress || 0), 0) / objs.length
                  )
                : 0;

            return (
              <div
                key={plan.id}
                className="rounded-xl border border-border bg-card p-5 shadow-xs hover:shadow-sm transition-all"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-accent bg-accent/10 border border-accent/25 px-2 py-0.5 rounded-md">
                        {plan.reference_code}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${PLAN_STATUS_STYLE[plan.status]}`}
                      >
                        {PLAN_STATUS_LABEL[plan.status]}
                      </span>
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                        {plan.entry_mode === "upload" ? "Document Upload" : "ERP Form"}
                      </span>
                      {plan.directive_ref && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/10 border border-blue-500/20 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300">
                          <IconCompass size={10} />
                          Linked: {plan.directive_ref}
                        </span>
                      )}
                    </div>

                    <Link
                      href={`/plans/${plan.id}`}
                      className="block text-base font-bold text-foreground hover:text-accent transition-colors"
                    >
                      {plan.title}
                    </Link>

                    {plan.summary && (
                      <p className="text-xs text-muted-foreground line-clamp-2">
                        {plan.summary}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
                      <span className="inline-flex items-center gap-1 font-medium text-foreground">
                        <IconBuilding size={12} />
                        {plan.department}
                      </span>
                      <span>By {plan.author_name || "Staff"}</span>
                      <span className="inline-flex items-center gap-1">
                        <IconCalendar size={12} />
                        {plan.period_start} → {plan.period_end}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <IconCheckCircle size={12} />
                        {objs.length} milestone{objs.length === 1 ? "" : "s"} ({avgProgress}% avg)
                      </span>
                      {plan.attachments.length > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <IconFileText size={12} />
                          {plan.attachments.length} file{plan.attachments.length === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={`/api/plans/${plan.id}/export?format=docx`}
                      download
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
                    >
                      <IconDownload size={12} />
                      Letterhead
                    </a>
                    <Link
                      href={`/plans/${plan.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
                    >
                      Inspect Plan
                      <IconArrowRight size={13} />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}

          <TablePagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={filtered.length}
            onPageChange={(page) => setCurrentPage(page)}
          />
        </div>
      )}

      {/* Submit Action Plan Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-5 backdrop-blur-xs">
          <div className="w-full max-w-5xl max-h-[92vh] rounded-xl border border-border bg-card shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-6 py-4 bg-muted/30 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <IconTarget size={18} />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-foreground">
                    Add Plan · Planning Format
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Complete the planning sheet fields below. Your plan is saved in the same structure as the approved format.
                  </p>
                </div>
              </div>
                <button type="button" onClick={loadDemoPlan} className="mr-auto inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted"><IconFileText size={14} />Load demo</button>
                <button
                type="button"
                onClick={resetModal}
                className="rounded-md p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <IconX size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              {/* Dual Mode Toggle */}
              <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 p-2.5">
                <span className="text-xs font-semibold text-foreground pl-1">
                  Data Entry Mode
                </span>
                <div className="inline-flex rounded-md bg-muted p-0.5 text-xs border border-border/60">
                  <button
                    type="button"
                    onClick={() => setEntryMode("form")}
                    className={`rounded px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                      entryMode === "form"
                        ? "bg-card text-foreground shadow-2xs"
                        : "text-muted-foreground"
                    }`}
                  >
                    ERP Structured Form
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryMode("upload")}
                    className={`rounded px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                      entryMode === "upload"
                        ? "bg-card text-foreground shadow-2xs"
                        : "text-muted-foreground"
                    }`}
                  >
                    File Upload
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-foreground mb-1">
                    Action Plan Title *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Q4 Fleet Maintenance & Fuel Cost Reduction Plan"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1">
                    Department / Business Unit
                  </label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1">
                    Linked Directive (Optional)
                  </label>
                  <select
                    value={directiveId}
                    onChange={(e) => setDirectiveId(e.target.value)}
                    className="w-full rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground"
                  >
                    <option value="">Standalone Plan (No Directive Link)</option>
                    {directives.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.reference_code} — {d.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={periodStart}
                    onChange={(e) => setPeriodStart(e.target.value)}
                    className="w-full rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1">
                    Target Completion Date
                  </label>
                  <input
                    type="date"
                    value={periodEnd}
                    onChange={(e) => setPeriodEnd(e.target.value)}
                    className="w-full rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">
                  Executive Overview / Objectives Summary
                </label>
                <textarea
                  rows={2}
                  placeholder="Briefly describe the expected operational impact and scope of this plan..."
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  className="w-full rounded-lg border border-border bg-card p-3 text-xs text-foreground"
                />
              </div>

              {/* Unlimited Objective/Goal Groups & Activity Rows */}
              <section className="space-y-4" aria-labelledby="planning-format-title">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-gradient-to-r from-muted/70 to-card px-4 py-3.5 sm:px-5">
                  <div>
                    <h4 id="planning-format-title" className="font-display text-base font-bold tracking-tight text-foreground">
                      Planning Format ({groups.length} {groups.length === 1 ? "Objective" : "Objectives"} · {groups.reduce((acc, g) => acc + g.rows.length, 0)} rows)
                    </h4>
                    <p className="text-xs text-muted-foreground">
                      Add as many Objective &amp; Goal groups and activity rows as your plan needs.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowExtendedFields((v) => !v)}
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                        showExtendedFields
                          ? "border-accent bg-accent/10 text-accent"
                          : "border-border bg-card text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {showExtendedFields ? "Hide Owner / Date / Resources" : "+ Owner / Date / Resources"}
                    </button>
                    <button
                      type="button"
                      onClick={addGroup}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
                    >
                      <IconPlus size={13} />
                      Add Objective &amp; Goal
                    </button>
                  </div>
                </div>

                {groups.map((group, gIdx) => (
                  <div key={group.id} className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2.5 sm:px-5">
                      <span className="text-xs font-bold text-foreground">
                        Section {gIdx + 1} · {group.rows.length} {group.rows.length === 1 ? "Activity" : "Activities"}
                      </span>
                      {groups.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeGroup(group.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-500/25 px-2 py-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <IconTrash size={12} />
                          Remove Section
                        </button>
                      )}
                    </div>

                    <div className="grid gap-3 border-b border-border p-4 sm:grid-cols-2 sm:p-5">
                      <label className="block space-y-1.5">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                          Objective {gIdx + 1}
                        </span>
                        <input
                          type="text"
                          value={group.objectiveName}
                          onChange={(e) => updateGroupMeta(group.id, "objectiveName", e.target.value)}
                          placeholder={`Enter objective ${gIdx + 1}`}
                          className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs sm:text-sm text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/15"
                        />
                      </label>
                      <label className="block space-y-1.5">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                          Goal {gIdx + 1}
                        </span>
                        <input
                          type="text"
                          value={group.goalName}
                          onChange={(e) => updateGroupMeta(group.id, "goalName", e.target.value)}
                          placeholder={`Enter goal ${gIdx + 1}`}
                          className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs sm:text-sm text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/15"
                        />
                      </label>
                    </div>

                    <div className="hidden gap-3 bg-muted/25 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground md:grid md:grid-cols-[2.5rem_minmax(0,2fr)_minmax(7rem,1fr)_minmax(8rem,1.1fr)_minmax(6.5rem,0.8fr)_2.25rem] md:px-5">
                      <span>S.No</span>
                      <span>Planned Activities</span>
                      <span>Base line</span>
                      <span>KPI</span>
                      <span>Target</span>
                      <span className="text-right">Del</span>
                    </div>

                    <div className="space-y-3 p-3 sm:p-4 md:space-y-0 md:p-0">
                      {group.rows.map((obj, rIdx) => (
                        <div key={rIdx} className="rounded-xl border border-border/80 bg-background p-3 md:rounded-none md:border-0 md:border-t md:border-border md:px-5 md:py-3 space-y-2">
                          <div className="grid gap-2.5 md:grid-cols-[2.5rem_minmax(0,2fr)_minmax(7rem,1fr)_minmax(8rem,1.1fr)_minmax(6.5rem,0.8fr)_2.25rem] md:items-center">
                            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-muted font-mono text-xs font-bold text-muted-foreground md:h-auto md:w-auto md:justify-start md:bg-transparent">
                              {rIdx + 1}
                            </span>
                            <label className="space-y-1 md:space-y-0">
                              <span className="text-[10px] font-semibold text-muted-foreground md:sr-only">Planned Activity</span>
                              <input
                                aria-label={`Section ${gIdx + 1} Planned activity ${rIdx + 1}`}
                                type="text"
                                placeholder="Planned activity"
                                value={obj.activity}
                                onChange={(e) => updateGroupRow(group.id, rIdx, "activity", e.target.value)}
                                className="w-full rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/15"
                              />
                            </label>
                            <label className="space-y-1 md:space-y-0">
                              <span className="text-[10px] font-semibold text-muted-foreground md:sr-only">Base line</span>
                              <input
                                aria-label={`Section ${gIdx + 1} Baseline ${rIdx + 1}`}
                                type="text"
                                placeholder="Base line"
                                value={obj.baseline || ""}
                                onChange={(e) => updateGroupRow(group.id, rIdx, "baseline", e.target.value)}
                                className="w-full rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/15"
                              />
                            </label>
                            <label className="space-y-1 md:space-y-0">
                              <span className="text-[10px] font-semibold text-muted-foreground md:sr-only">KPI</span>
                              <input
                                aria-label={`Section ${gIdx + 1} KPI ${rIdx + 1}`}
                                type="text"
                                placeholder="KPI"
                                value={obj.kpi}
                                onChange={(e) => updateGroupRow(group.id, rIdx, "kpi", e.target.value)}
                                className="w-full rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/15"
                              />
                            </label>
                            <label className="space-y-1 md:space-y-0">
                              <span className="text-[10px] font-semibold text-muted-foreground md:sr-only">Target</span>
                              <input
                                aria-label={`Section ${gIdx + 1} Target ${rIdx + 1}`}
                                type="text"
                                placeholder="Target"
                                value={obj.target || ""}
                                onChange={(e) => updateGroupRow(group.id, rIdx, "target", e.target.value)}
                                className="w-full rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/15"
                              />
                            </label>
                            <div className="flex justify-end">
                              <button
                                type="button"
                                disabled={group.rows.length <= 1}
                                onClick={() => removeActivityRow(group.id, rIdx)}
                                title="Remove activity row"
                                className="rounded-md p-1.5 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                              >
                                <IconX size={14} />
                              </button>
                            </div>
                          </div>

                          {showExtendedFields && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 md:pl-[2.5rem] md:pr-[2.25rem]">
                              <input
                                type="text"
                                placeholder="Responsible Owner"
                                value={obj.owner || ""}
                                onChange={(e) => updateGroupRow(group.id, rIdx, "owner", e.target.value)}
                                className="rounded-lg border border-border bg-card px-3 py-1.5 text-[11px] text-foreground"
                              />
                              <input
                                type="date"
                                aria-label="Target Date"
                                value={obj.targetDate || ""}
                                onChange={(e) => updateGroupRow(group.id, rIdx, "targetDate", e.target.value)}
                                className="rounded-lg border border-border bg-card px-3 py-1.5 text-[11px] text-foreground"
                              />
                              <input
                                type="text"
                                placeholder="Resources / Budget Needed"
                                value={obj.resources || ""}
                                onChange={(e) => updateGroupRow(group.id, rIdx, "resources", e.target.value)}
                                className="rounded-lg border border-border bg-card px-3 py-1.5 text-[11px] text-foreground"
                              />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/20 px-4 py-2.5 sm:px-5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => addActivityRow(group.id, 1)}
                          className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
                        >
                          <IconPlus size={12} />
                          Add Activity Row
                        </button>
                        <button
                          type="button"
                          onClick={() => addActivityRow(group.id, 3)}
                          className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                        >
                          +3 Rows
                        </button>
                      </div>
                      <span className="text-[11px] text-muted-foreground">
                        {group.rows.filter((r) => r.activity.trim()).length} filled of {group.rows.length} rows
                      </span>
                    </div>
                  </div>
                ))}
              </section>

              {/* File Upload Area */}
              <div className="rounded-lg border border-dashed border-border bg-muted/20 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <IconUpload size={14} className="text-muted-foreground" />
                    Upload Action Plan File (PDF, DOCX, XLSX)
                  </span>
                  <label className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-[11px] font-semibold text-foreground hover:bg-muted cursor-pointer">
                    <IconPaperclip size={12} />
                    {uploading ? "Uploading..." : "Choose File"}
                    <input
                      type="file"
                      className="hidden"
                      disabled={uploading}
                      onChange={handleUpload}
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.png,.jpg,.jpeg"
                    />
                  </label>
                </div>
                {attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {attachments.map((f) => (
                      <span
                        key={f.id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[11px]"
                      >
                        <IconPaperclip size={11} className="text-accent" />
                        {f.file_name}
                        <button
                          type="button"
                          onClick={() =>
                            setAttachments((prev) => prev.filter((x) => x.id !== f.id))
                          }
                          className="text-muted-foreground hover:text-rose-500 cursor-pointer"
                        >
                          <IconX size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {modalError && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                  {modalError}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border px-6 py-4 bg-card shrink-0">
              <button
                type="button"
                onClick={resetModal}
                className="rounded-lg border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSubmitPlan("draft")}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted px-3.5 py-1.5 text-xs font-semibold text-foreground hover:bg-muted/80 disabled:opacity-50 cursor-pointer"
              >
                <IconClock size={12} />
                Save Draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSubmitPlan("submitted")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                <IconSend size={13} />
                {saving ? "Submitting..." : "Submit Action Plan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

