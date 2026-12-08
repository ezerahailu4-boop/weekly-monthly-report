"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  IconCheckCircle,
  IconEdit,
  IconMessageSquare,
  IconPlus,
  IconSave,
  IconSend,
  IconTrash,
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
  objectivesToGroups,
  validatePlanningGroups,
  type PlanningGroup,
} from "@/lib/planGroups";

export function PlanDetailInteractive({
  initialPlan,
  canEdit,
  isPrivileged,
}: {
  initialPlan: ActionPlanRow;
  canEdit: boolean;
  isPrivileged: boolean;
}) {
  const router = useRouter();
  const [plan, setPlan] = useState<ActionPlanRow>(initialPlan);
  const [groups, setGroups] = useState<PlanningGroup[]>(() =>
    objectivesToGroups(Array.isArray(initialPlan.objectives) ? initialPlan.objectives : [])
  );
  const [editStructure, setEditStructure] = useState(false);
  const [reviewNotes, setReviewNotes] = useState(initialPlan.review_notes || "");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const canModifyStructure =
    canEdit &&
    (plan.status === "draft" || plan.status === "revision_requested" || isPrivileged);

  const flattenedCount = groupsToObjectives(groups).length;

  async function saveUpdate(payload: Record<string, unknown>, okMsg: string) {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/plans/${plan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setNotice({ type: "err", text: data.error || "Update failed." });
      } else {
        setPlan(data.plan);
        setGroups(
          objectivesToGroups(Array.isArray(data.plan.objectives) ? data.plan.objectives : [])
        );
        setEditStructure(false);
        setNotice({ type: "ok", text: okMsg });
        router.refresh();
      }
    } finally {
      setSaving(false);
    }
  }

  function handleSaveStructure(nextStatus?: ActionPlanStatus) {
    const err = validatePlanningGroups(groups);
    if (err) {
      setNotice({ type: "err", text: err });
      return;
    }
    const nextObjectives = groupsToObjectives(groups);
    const payload: Record<string, unknown> = { objectives: nextObjectives };
    if (nextStatus) payload.status = nextStatus;

    const msg =
      nextStatus === "submitted"
        ? "Plan updated and submitted for Direction review."
        : "Planning sections and activities saved.";
    void saveUpdate(payload, msg);
  }

  function updateRow(
    groupId: string,
    rowIdx: number,
    patch: Partial<ActionPlanObjective>
  ) {
    setGroups((prev) =>
      prev.map((g) =>
        g.id === groupId
          ? {
              ...g,
              rows: g.rows.map((r, i) => (i === rowIdx ? { ...r, ...patch } : r)),
            }
          : g
      )
    );
  }

  function updateGroupMeta(
    groupId: string,
    field: "objectiveName" | "goalName",
    value: string
  ) {
    setGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, [field]: value } : g))
    );
  }

  function addGroup() {
    setGroups((prev) => [...prev, createEmptyPlanGroup({ rowCount: 2 })]);
    setEditStructure(true);
  }

  function removeGroup(groupId: string) {
    setGroups((prev) => (prev.length <= 1 ? prev : prev.filter((g) => g.id !== groupId)));
  }

  function addRow(groupId: string) {
    setGroups((prev) =>
      prev.map((g) =>
        g.id === groupId ? { ...g, rows: [...g.rows, emptyActionPlanObjective()] } : g
      )
    );
  }

  function removeRow(groupId: string, rowIdx: number) {
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId || g.rows.length <= 1) return g;
        return { ...g, rows: g.rows.filter((_, idx) => idx !== rowIdx) };
      })
    );
  }

  return (
    <div className="space-y-6">
      {notice && (
        <div
          className={`rounded-xl border p-3.5 text-xs font-medium flex items-center justify-between ${
            notice.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-brand"
              : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <IconX size={14} />
          </button>
        </div>
      )}

      {/* Milestones & Progress Tracking */}
      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3.5 bg-muted/30">
          <h2 className="font-display text-sm font-bold text-foreground">
            Planning Format &amp; Progress ({groups.length}{" "}
            {groups.length === 1 ? "Objective" : "Objectives"} · {flattenedCount}{" "}
            {flattenedCount === 1 ? "Activity" : "Activities"})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {canModifyStructure && (
              <>
                <button
                  type="button"
                  onClick={() => setEditStructure((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    editStructure
                      ? "border-accent bg-accent/10 text-accent"
                      : "border-border bg-card text-foreground hover:bg-muted"
                  }`}
                >
                  <IconEdit size={12} />
                  {editStructure ? "Done Editing Rows" : "Edit Objectives & Rows"}
                </button>
                {editStructure && (
                  <button
                    type="button"
                    onClick={addGroup}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
                  >
                    <IconPlus size={12} />
                    Add Objective &amp; Goal
                  </button>
                )}
              </>
            )}

            {canEdit && (flattenedCount > 0 || editStructure) && (
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  editStructure
                    ? handleSaveStructure()
                    : saveUpdate({ objectives: groupsToObjectives(groups) }, "Milestone progress saved.")
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                <IconSave size={12} />
                {editStructure ? "Save Plan Changes" : "Save Progress"}
              </button>
            )}

            {canEdit && (plan.status === "draft" || plan.status === "revision_requested") && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSaveStructure("submitted")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                <IconSend size={12} />
                {plan.status === "revision_requested" ? "Resubmit Plan" : "Submit Plan"}
              </button>
            )}
          </div>
        </div>

        {groups.length === 0 || (flattenedCount === 0 && !editStructure) ? (
          <div className="p-6 text-xs text-muted-foreground">
            This action plan was submitted via document upload attachment.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {groups.map((group, gIdx) => (
              <div key={group.id} className="space-y-0">
                <div className="grid gap-3 border-b border-border bg-muted/15 px-5 py-4 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Objective {gIdx + 1}
                      </p>
                      {editStructure && groups.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeGroup(group.id)}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          <IconTrash size={11} />
                          Remove Section
                        </button>
                      )}
                    </div>
                    {editStructure ? (
                      <input
                        type="text"
                        value={group.objectiveName}
                        onChange={(e) => updateGroupMeta(group.id, "objectiveName", e.target.value)}
                        className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground"
                      />
                    ) : (
                      <p className="mt-1 text-sm font-semibold text-foreground">
                        {group.objectiveName || "—"}
                      </p>
                    )}
                  </div>

                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      Goal {gIdx + 1}
                    </p>
                    {editStructure ? (
                      <input
                        type="text"
                        value={group.goalName}
                        onChange={(e) => updateGroupMeta(group.id, "goalName", e.target.value)}
                        className="mt-1 w-full rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground"
                      />
                    ) : (
                      <p className="mt-1 text-sm font-semibold text-foreground">
                        {group.goalName || "—"}
                      </p>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/25 text-[11px] uppercase tracking-wider text-muted-foreground border-b border-border">
                      <tr>
                        <th className="px-4 py-2.5">#</th>
                        <th className="px-4 py-2.5">Planned Activities</th>
                        <th className="px-3 py-2.5">Base line</th>
                        <th className="px-3 py-2.5">KPI</th>
                        <th className="px-3 py-2.5">Target</th>
                        <th className="px-3 py-2.5">Owner / Date</th>
                        <th className="px-4 py-2.5">Progress</th>
                        {editStructure && <th className="px-3 py-2.5 text-right">Del</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {group.rows.map((obj, idx) => (
                        <tr key={idx}>
                          <td className="px-4 py-3 text-muted-foreground font-mono">{idx + 1}</td>
                          <td className="px-4 py-3 font-semibold text-foreground min-w-[180px]">
                            {editStructure ? (
                              <input
                                type="text"
                                value={obj.activity}
                                onChange={(e) =>
                                  updateRow(group.id, idx, { activity: e.target.value })
                                }
                                className="w-full rounded border border-border bg-card px-2 py-1 text-xs font-normal"
                              />
                            ) : (
                              obj.activity
                            )}
                          </td>
                          <td className="px-3 py-3 text-muted-foreground">
                            {editStructure ? (
                              <input
                                type="text"
                                value={obj.baseline || ""}
                                onChange={(e) =>
                                  updateRow(group.id, idx, { baseline: e.target.value })
                                }
                                className="w-full rounded border border-border bg-card px-2 py-1 text-xs text-foreground"
                              />
                            ) : (
                              obj.baseline || "—"
                            )}
                          </td>
                          <td className="px-3 py-3 text-muted-foreground">
                            {editStructure ? (
                              <input
                                type="text"
                                value={obj.kpi}
                                onChange={(e) =>
                                  updateRow(group.id, idx, { kpi: e.target.value })
                                }
                                className="w-full rounded border border-border bg-card px-2 py-1 text-xs text-foreground"
                              />
                            ) : (
                              obj.kpi || "—"
                            )}
                          </td>
                          <td className="px-3 py-3 text-muted-foreground">
                            {editStructure ? (
                              <input
                                type="text"
                                value={obj.target || ""}
                                onChange={(e) =>
                                  updateRow(group.id, idx, { target: e.target.value })
                                }
                                className="w-full rounded border border-border bg-card px-2 py-1 text-xs text-foreground"
                              />
                            ) : (
                              obj.target || "—"
                            )}
                          </td>
                          <td className="px-3 py-3 text-muted-foreground">
                            {editStructure ? (
                              <div className="space-y-1">
                                <input
                                  type="text"
                                  placeholder="Owner"
                                  value={obj.owner || ""}
                                  onChange={(e) =>
                                    updateRow(group.id, idx, { owner: e.target.value })
                                  }
                                  className="w-full rounded border border-border bg-card px-2 py-1 text-[11px] text-foreground"
                                />
                                <input
                                  type="date"
                                  value={obj.targetDate || ""}
                                  onChange={(e) =>
                                    updateRow(group.id, idx, { targetDate: e.target.value })
                                  }
                                  className="w-full rounded border border-border bg-card px-2 py-1 text-[11px] text-foreground"
                                />
                              </div>
                            ) : (
                              <div className="text-[11px]">
                                <div>{obj.owner || "—"}</div>
                                {obj.targetDate && (
                                  <div className="text-muted-foreground font-mono">{obj.targetDate}</div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 min-w-[155px]">
                            {canEdit ? (
                              <div className="flex items-center gap-2">
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  step={5}
                                  value={Number(obj.progress || 0)}
                                  onChange={(e) => {
                                    const val = Number(e.target.value);
                                    updateRow(group.id, idx, {
                                      progress: val,
                                      status:
                                        val >= 100
                                          ? "completed"
                                          : val > 0
                                          ? "in_progress"
                                          : "not_started",
                                    });
                                  }}
                                  className="w-24 accent-accent"
                                />
                                <span className="font-mono font-bold tabular-nums w-9 text-right">
                                  {obj.progress || 0}%
                                </span>
                              </div>
                            ) : (
                              <span className="font-mono font-bold">{obj.progress || 0}%</span>
                            )}
                          </td>
                          {editStructure && (
                            <td className="px-3 py-3 text-right">
                              <button
                                type="button"
                                disabled={group.rows.length <= 1}
                                onClick={() => removeRow(group.id, idx)}
                                className="rounded p-1 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                              >
                                <IconX size={13} />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {editStructure && (
                  <div className="border-t border-border bg-muted/15 px-5 py-2.5">
                    <button
                      type="button"
                      onClick={() => addRow(group.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-3 py-1 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
                    >
                      <IconPlus size={12} />
                      Add Activity Row
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Direction & Admin Review Box */}
      {isPrivileged && (
        <div className="rounded-xl border border-border bg-card p-5 space-y-3 shadow-xs">
          <h2 className="font-display text-sm font-bold text-foreground flex items-center gap-2">
            <IconMessageSquare size={15} className="text-accent" />
            Direction &amp; Admin Review
          </h2>
          <textarea
            rows={3}
            placeholder="Record approval remarks, conditions, or revision guidance..."
            value={reviewNotes}
            onChange={(e) => setReviewNotes(e.target.value)}
            className="w-full rounded-lg border border-border bg-card p-3 text-xs text-foreground"
          />
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                {
                  status: "approved" as ActionPlanStatus,
                  label: "Approve Action Plan",
                  cls: "bg-emerald-600 text-white hover:bg-emerald-700",
                },
                {
                  status: "revision_requested" as ActionPlanStatus,
                  label: "Request Revision",
                  cls: "border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20",
                },
                {
                  status: "completed" as ActionPlanStatus,
                  label: "Mark Completed",
                  cls: "bg-primary text-primary-foreground hover:opacity-90",
                },
              ] as const
            ).map((btn) => (
              <button
                key={btn.status}
                type="button"
                disabled={saving}
                onClick={() =>
                  saveUpdate(
                    { status: btn.status, review_notes: reviewNotes },
                    `Plan status updated to ${btn.status.replace("_", " ")}.`
                  )
                }
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${btn.cls}`}
              >
                <IconCheckCircle size={13} />
                {btn.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
