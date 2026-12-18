import type { ActionPlanRow } from "@/types/plan";
import type { WeeklyKpiRow } from "@/types/report";

export type PlanImportScope = "mine" | "department" | "all";

export interface PlanOwnerOption {
  id: string;
  name: string;
}

export function normalizeDepartmentName(department?: string | null): string {
  return (department || "").trim().toLowerCase();
}

export function isImportablePlan(plan: Pick<ActionPlanRow, "status">): boolean {
  return plan.status === "submitted" || plan.status === "approved";
}

export function countPlanActivities(plan: Pick<ActionPlanRow, "objectives">): number {
  if (!Array.isArray(plan.objectives)) return 0;
  return plan.objectives.filter((objective) => Boolean(objective?.activity?.trim())).length;
}

export function pickDefaultImportScope(
  plans: ActionPlanRow[],
  userId: string,
  userDepartment: string
): PlanImportScope {
  const eligible = plans.filter(isImportablePlan);
  if (userId && eligible.some((plan) => plan.user_id === userId)) {
    return "mine";
  }
  const normalizedUserDept = normalizeDepartmentName(userDepartment);
  if (
    normalizedUserDept &&
    eligible.some((plan) => normalizeDepartmentName(plan.department) === normalizedUserDept)
  ) {
    return "department";
  }
  return "all";
}

export function filterPlansByScope(
  plans: ActionPlanRow[],
  scope: PlanImportScope,
  userId: string,
  userDepartment: string
): ActionPlanRow[] {
  const eligible = plans.filter(isImportablePlan);
  if (scope === "mine") {
    return eligible.filter((plan) => plan.user_id === userId);
  }
  if (scope === "department") {
    const normalizedUserDept = normalizeDepartmentName(userDepartment);
    if (!normalizedUserDept) return [];
    return eligible.filter(
      (plan) => normalizeDepartmentName(plan.department) === normalizedUserDept
    );
  }
  return eligible;
}

export function extractPlanFilterOptions(
  scopedPlans: ActionPlanRow[]
): { departments: string[]; owners: PlanOwnerOption[] } {
  const deptMap = new Map<string, string>();
  const ownerMap = new Map<string, string>();

  for (const plan of scopedPlans) {
    const dept = (plan.department || "").trim();
    const deptKey = dept.toLowerCase();
    if (dept && !deptMap.has(deptKey)) {
      deptMap.set(deptKey, dept);
    }
    if (plan.user_id) {
      const displayName = (plan.author_name || plan.author_email || "Staff Member").trim();
      if (!ownerMap.has(plan.user_id)) {
        ownerMap.set(plan.user_id, displayName);
      }
    }
  }

  return {
    departments: Array.from(deptMap.values()).sort((a, b) => a.localeCompare(b)),
    owners: Array.from(ownerMap.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export function filterImportablePlans(params: {
  plans: ActionPlanRow[];
  userId: string;
  userDepartment: string;
  scope: PlanImportScope;
  departmentFilter: string;
  ownerIdFilter: string;
  query?: string;
}): ActionPlanRow[] {
  const scoped = filterPlansByScope(
    params.plans,
    params.scope,
    params.userId,
    params.userDepartment
  );

  const normalizedDeptFilter = normalizeDepartmentName(
    params.departmentFilter === "all" ? "" : params.departmentFilter
  );
  const ownerIdFilter = params.ownerIdFilter === "all" ? "" : params.ownerIdFilter;
  const search = (params.query || "").trim().toLowerCase();

  return scoped.filter((plan) => {
    if (
      normalizedDeptFilter &&
      normalizeDepartmentName(plan.department) !== normalizedDeptFilter
    ) {
      return false;
    }
    if (ownerIdFilter && plan.user_id !== ownerIdFilter) {
      return false;
    }
    if (search) {
      const haystack = [
        plan.reference_code,
        plan.title,
        plan.department,
        plan.author_name,
        plan.author_email,
        plan.company_name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });
}

export function planToWeeklyKpiRows(plan: ActionPlanRow): WeeklyKpiRow[] {
  if (!Array.isArray(plan.objectives)) return [];
  return plan.objectives
    .filter((objective) => Boolean(objective?.activity?.trim()))
    .map((objective) => ({
      kpi: objective.activity.trim(),
      target: objective.target || objective.kpi || "",
      performance: "",
      percentAchievement: "",
      remark: `From ${plan.reference_code} · ${plan.title} · ${objective.progress}% complete (${objective.status.replaceAll("_", " ")})`,
    }));
}
