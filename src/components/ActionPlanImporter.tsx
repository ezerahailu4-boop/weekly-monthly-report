"use client";

import { useMemo, useState } from "react";
import {
  IconBuilding,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTarget,
  IconUser,
} from "@/components/Icons";
import {
  countPlanActivities,
  extractPlanFilterOptions,
  filterImportablePlans,
  filterPlansByScope,
  isImportablePlan,
  type PlanImportScope,
} from "@/lib/planImport";
import type { ActionPlanRow } from "@/types/plan";

interface ActionPlanImporterProps {
  plans: ActionPlanRow[];
  loading: boolean;
  importedPlanIds: string[];
  statusMessage: string;
  userId: string;
  userDepartment: string;
  userRole: string;
  scope: PlanImportScope;
  onScopeChange: (scope: PlanImportScope) => void;
  onRefresh: () => void;
  onImportPlan: (plan: ActionPlanRow) => void;
}

export function ActionPlanImporter({
  plans,
  loading,
  importedPlanIds,
  statusMessage,
  userId,
  userDepartment,
  userRole,
  scope,
  onScopeChange,
  onRefresh,
  onImportPlan,
}: ActionPlanImporterProps) {
  const [expanded, setExpanded] = useState(true);
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [ownerIdFilter, setOwnerIdFilter] = useState("all");
  const [query, setQuery] = useState("");

  const eligiblePlans = useMemo(() => plans.filter(isImportablePlan), [plans]);
  const myCount = useMemo(
    () => filterPlansByScope(eligiblePlans, "mine", userId, userDepartment).length,
    [eligiblePlans, userId, userDepartment]
  );
  const deptCount = useMemo(
    () => filterPlansByScope(eligiblePlans, "department", userId, userDepartment).length,
    [eligiblePlans, userId, userDepartment]
  );
  const allCount = eligiblePlans.length;

  const isPrivileged = userRole === "admin" || userRole === "super_admin";
  const showAllTab = isPrivileged || allCount > Math.max(myCount, deptCount);

  const scopedPlans = useMemo(
    () => filterPlansByScope(eligiblePlans, scope, userId, userDepartment),
    [eligiblePlans, scope, userId, userDepartment]
  );
  const filterOptions = useMemo(
    () => extractPlanFilterOptions(scopedPlans),
    [scopedPlans]
  );

  const filteredPlans = useMemo(
    () =>
      filterImportablePlans({
        plans: eligiblePlans,
        userId,
        userDepartment,
        scope,
        departmentFilter,
        ownerIdFilter,
        query,
      }),
    [eligiblePlans, userId, userDepartment, scope, departmentFilter, ownerIdFilter, query]
  );

  function handleScopeSelect(next: PlanImportScope) {
    onScopeChange(next);
    setDepartmentFilter("all");
    setOwnerIdFilter("all");
    setQuery("");
  }

  return (
    <div className="mb-4 rounded-xl border border-border bg-muted/30 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-primary/10 text-primary">
              <IconTarget size={14} />
            </span>
            <p className="text-sm font-semibold text-foreground">
              Import Action Plan
            </p>
            <span className="rounded-full border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              {allCount} available
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Browse by your own ID or department and click Import to copy planned activities into Section 3.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
          >
            <IconRefresh size={13} className={loading ? "animate-spin" : ""} />
            {loading ? "Loading…" : "Refresh"}
          </button>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted"
          >
            {expanded ? (
              <>
                <IconChevronUp size={13} /> Hide
              </>
            ) : (
              <>
                <IconChevronDown size={13} /> Browse ({filteredPlans.length})
              </>
            )}
          </button>
        </div>
      </div>

      {statusMessage && (
        <p className="mt-2 text-xs text-muted-foreground" role="status">
          {statusMessage}
        </p>
      )}

      {expanded && (
        <div className="mt-3 space-y-3 border-t border-border/70 pt-3">
          {/* Scope pills: My Plans / My Department / All */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap rounded-lg border border-border bg-card p-0.5">
              <button
                type="button"
                onClick={() => handleScopeSelect("mine")}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  scope === "mine"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                My Plans ({myCount})
              </button>
              <button
                type="button"
                onClick={() => handleScopeSelect("department")}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  scope === "department"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {userDepartment ? `${userDepartment} (${deptCount})` : `My Department (${deptCount})`}
              </button>
              {showAllTab && (
                <button
                  type="button"
                  onClick={() => handleScopeSelect("all")}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    scope === "all"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  All Accessible ({allCount})
                </button>
              )}
            </div>

            {importedPlanIds.length > 0 && (
              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                {importedPlanIds.length} plan{importedPlanIds.length === 1 ? "" : "s"} imported into draft
              </span>
            )}
          </div>

          {/* Search + User / Department filters when multiple choices exist */}
          {scopedPlans.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[190px]">
                <IconSearch
                  size={13}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search Plan ID, title, owner, or department..."
                  className="w-full rounded-lg border border-border bg-card py-1.5 pl-8 pr-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/25"
                />
              </div>

              {filterOptions.departments.length > 1 && (
                <select
                  aria-label="Filter plans by department"
                  value={departmentFilter}
                  onChange={(e) => setDepartmentFilter(e.target.value)}
                  className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/25"
                >
                  <option value="all">All Departments ({filterOptions.departments.length})</option>
                  {filterOptions.departments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              )}

              {filterOptions.owners.length > 1 && (
                <select
                  aria-label="Filter plans by user"
                  value={ownerIdFilter}
                  onChange={(e) => setOwnerIdFilter(e.target.value)}
                  className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/25"
                >
                  <option value="all">All Users ({filterOptions.owners.length})</option>
                  {filterOptions.owners.map((owner) => (
                    <option key={owner.id} value={owner.id}>
                      {owner.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {/* Plan list */}
          {filteredPlans.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-card/60 px-3 py-4 text-center text-xs text-muted-foreground">
              {loading
                ? "Loading submitted and approved action plans..."
                : scope === "mine"
                ? "You have not submitted an action plan under your account yet. Switch to My Department or create one in Action Plans."
                : scope === "department"
                ? `No submitted or approved action plans found for ${userDepartment || "your department"}.`
                : "No matching submitted or approved action plans found."}
            </div>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto pr-0.5">
              {filteredPlans.map((plan) => {
                const activityCount = countPlanActivities(plan);
                const alreadyImported = importedPlanIds.includes(plan.id);
                const isMine = plan.user_id === userId;
                const statusBadge =
                  plan.status === "approved"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300";

                return (
                  <div
                    key={plan.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2.5 transition-colors hover:border-border/80"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                          {plan.reference_code}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold capitalize ${statusBadge}`}
                        >
                          {plan.status}
                        </span>
                        {isMine && (
                          <span className="rounded border border-primary/25 bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                            Mine
                          </span>
                        )}
                        <span className="truncate text-xs font-semibold text-foreground">
                          {plan.title}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <IconUser size={11} />
                          {plan.author_name || plan.author_email || "Staff"}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <IconBuilding size={11} />
                          {plan.department}
                        </span>
                        <span>
                          {plan.period_start} → {plan.period_end}
                        </span>
                        <span className="font-medium text-foreground/80">
                          {activityCount} {activityCount === 1 ? "activity" : "activities"}
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {alreadyImported ? (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          <IconCheck size={13} />
                          Imported
                        </span>
                      ) : activityCount === 0 ? (
                        <span className="inline-flex items-center rounded-lg border border-border bg-muted px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground">
                          File attachment only
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onImportPlan(plan)}
                          className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 transition-colors"
                        >
                          <IconPlus size={13} />
                          Import
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
