import { describe, it, expect } from "vitest";
import type { ActionPlanRow } from "@/types/plan";
import {
  countPlanActivities,
  extractPlanFilterOptions,
  filterImportablePlans,
  pickDefaultImportScope,
  planToWeeklyKpiRows,
} from "../planImport";

function makePlan(overrides: Partial<ActionPlanRow> = {}): ActionPlanRow {
  return {
    id: "plan-1",
    reference_code: "YH-DFC-PLN-2026-4F93",
    user_id: "user-1",
    directive_id: null,
    title: "Weekly Ops Plan",
    department: "Operations & Logistics",
    period_start: "2026-12-14",
    period_end: "2026-12-18",
    entry_mode: "form",
    objectives: [
      {
        activity: "Complete dispatch audit",
        kpi: "Audits",
        target: "10",
        owner: "Ermias",
        targetDate: "2026-12-18",
        resources: "Team",
        progress: 50,
        status: "in_progress",
      },
    ],
    summary: "",
    attachments: [],
    status: "submitted",
    review_notes: null,
    reviewed_by: null,
    reviewed_at: null,
    author_name: "Ermias Solomon",
    author_email: "ermi@team.com",
    company_name: "Team Transport",
    created_at: "2026-12-18T08:00:00.000Z",
    updated_at: "2026-12-18T08:00:00.000Z",
    ...overrides,
  };
}

describe("planImport helpers", () => {
  const myPlan = makePlan({
    id: "p-mine",
    reference_code: "YH-DFC-PLN-2026-1111",
    user_id: "u-me",
    author_name: "Me User",
    department: "Operations & Logistics",
    status: "submitted",
  });
  const deptPlan = makePlan({
    id: "p-dept",
    reference_code: "YH-DFC-PLN-2026-2222",
    user_id: "u-colleague",
    author_name: "Colleague Lead",
    department: "operations & logistics",
    status: "approved",
  });
  const otherPlan = makePlan({
    id: "p-other",
    reference_code: "YH-DFC-PLN-2026-3333",
    user_id: "u-it",
    author_name: "IT Lead",
    department: "IT",
    status: "submitted",
  });
  const draftPlan = makePlan({
    id: "p-draft",
    user_id: "u-me",
    status: "draft",
  });

  it("picks default scope prioritizing user's own plans, then department, then all", () => {
    expect(pickDefaultImportScope([deptPlan, otherPlan, myPlan], "u-me", "Operations & Logistics")).toBe(
      "mine"
    );
    expect(pickDefaultImportScope([deptPlan, otherPlan], "u-me", "Operations & Logistics")).toBe(
      "department"
    );
    expect(pickDefaultImportScope([otherPlan], "u-me", "Operations & Logistics")).toBe("all");
  });

  it("filters out drafts and scopes cleanly by mine, department, or all + user/dept filters", () => {
    const all = [myPlan, deptPlan, otherPlan, draftPlan];

    expect(
      filterImportablePlans({
        plans: all,
        userId: "u-me",
        userDepartment: "Operations & Logistics",
        scope: "mine",
        departmentFilter: "all",
        ownerIdFilter: "all",
      }).map((p) => p.id)
    ).toEqual(["p-mine"]);

    expect(
      filterImportablePlans({
        plans: all,
        userId: "u-me",
        userDepartment: "Operations & Logistics",
        scope: "department",
        departmentFilter: "all",
        ownerIdFilter: "all",
      }).map((p) => p.id)
    ).toEqual(["p-mine", "p-dept"]);

    expect(
      filterImportablePlans({
        plans: all,
        userId: "u-me",
        userDepartment: "Operations & Logistics",
        scope: "all",
        departmentFilter: "IT",
        ownerIdFilter: "all",
      }).map((p) => p.id)
    ).toEqual(["p-other"]);

    expect(
      filterImportablePlans({
        plans: all,
        userId: "u-me",
        userDepartment: "Operations & Logistics",
        scope: "all",
        departmentFilter: "all",
        ownerIdFilter: "u-colleague",
      }).map((p) => p.id)
    ).toEqual(["p-dept"]);
  });

  it("searches by reference_code, title, department, or owner name", () => {
    const res = filterImportablePlans({
      plans: [myPlan, deptPlan, otherPlan],
      userId: "u-me",
      userDepartment: "Operations & Logistics",
      scope: "all",
      departmentFilter: "all",
      ownerIdFilter: "all",
      query: "3333",
    });
    expect(res.map((p) => p.id)).toEqual(["p-other"]);
  });

  it("extracts sorted department and owner filter options", () => {
    const options = extractPlanFilterOptions([myPlan, deptPlan, otherPlan]);
    expect(options.departments).toEqual(["IT", "Operations & Logistics"]);
    expect(options.owners.map((o) => o.name)).toEqual(["Colleague Lead", "IT Lead", "Me User"]);
  });

  it("counts structured activities and maps to editable weekly KPI rows", () => {
    expect(countPlanActivities(myPlan)).toBe(1);
    const rows = planToWeeklyKpiRows(myPlan);
    expect(rows).toEqual([
      {
        kpi: "Complete dispatch audit",
        target: "10",
        performance: "",
        percentAchievement: "",
        remark: "From YH-DFC-PLN-2026-1111 · Weekly Ops Plan · 50% complete (in progress)",
      },
    ]);
  });
});
