import { emptyActionPlanObjective, type ActionPlanObjective } from "@/types/plan";

export interface PlanningGroup {
  id: string;
  objectiveName: string;
  goalName: string;
  rows: ActionPlanObjective[];
}

let groupCounter = 0;

export function nextPlanGroupId(): string {
  groupCounter += 1;
  return `pg-${Date.now().toString(36)}-${groupCounter}`;
}

export function createEmptyPlanGroup(opts?: {
  rowCount?: number;
  objectiveName?: string;
  goalName?: string;
  rows?: ActionPlanObjective[];
}): PlanningGroup {
  const count = opts?.rowCount ?? 3;
  return {
    id: nextPlanGroupId(),
    objectiveName: opts?.objectiveName ?? "",
    goalName: opts?.goalName ?? "",
    rows:
      opts?.rows && opts.rows.length > 0
        ? opts.rows
        : Array.from({ length: count }, () => emptyActionPlanObjective()),
  };
}

/**
 * Group flat ActionPlanObjective[] rows into ordered Objective & Goal groups.
 * Fully backward-compatible with legacy plans (where all rows share Objective 1 / Goal 1).
 */
export function objectivesToGroups(objectives: ActionPlanObjective[]): PlanningGroup[] {
  if (!Array.isArray(objectives) || objectives.length === 0) {
    return [createEmptyPlanGroup()];
  }

  const groups: PlanningGroup[] = [];
  const keyToIndex = new Map<string, number>();

  for (const row of objectives) {
    const objName = (row.objectiveName || "").trim();
    const goalName = (row.goalName || "").trim();
    const key = `${objName}::${goalName}`;

    const existingIdx = keyToIndex.get(key);
    if (existingIdx !== undefined) {
      groups[existingIdx].rows.push({ ...row });
    } else {
      keyToIndex.set(key, groups.length);
      groups.push({
        id: nextPlanGroupId(),
        objectiveName: objName,
        goalName: goalName,
        rows: [{ ...row }],
      });
    }
  }

  return groups;
}

/**
 * Flatten PlanningGroup[] back into ActionPlanObjective[] for JSONB persistence and exports.
 * Filters out completely blank activity rows while preserving every group that has at least one filled activity.
 */
export function groupsToObjectives(groups: PlanningGroup[]): ActionPlanObjective[] {
  const result: ActionPlanObjective[] = [];
  for (const group of groups) {
    const objName = group.objectiveName.trim();
    const goalName = group.goalName.trim();
    for (const row of group.rows) {
      if (!row.activity.trim()) continue;
      result.push({
        ...row,
        activity: row.activity.trim(),
        baseline: row.baseline?.trim() || "",
        kpi: row.kpi?.trim() || "",
        target: row.target?.trim() || "",
        owner: row.owner?.trim() || "",
        targetDate: row.targetDate?.trim() || "",
        resources: row.resources?.trim() || "",
        objectiveName: objName,
        goalName: goalName,
      });
    }
  }
  return result;
}

export function validatePlanningGroups(groups: PlanningGroup[]): string | null {
  let totalActivities = 0;

  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    const hasActivity = g.rows.some((r) => r.activity.trim().length > 0);
    if (!hasActivity) continue;

    totalActivities += g.rows.filter((r) => r.activity.trim().length > 0).length;
    if (!g.objectiveName.trim() || !g.goalName.trim()) {
      return `Complete Objective ${i + 1} and Goal ${i + 1} for sections with planned activities.`;
    }
  }

  if (totalActivities === 0) {
    return "Enter at least one planned activity.";
  }

  return null;
}
