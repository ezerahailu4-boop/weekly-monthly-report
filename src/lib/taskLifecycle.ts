import type { TaskStatus } from "@/types/task";

export const VALID_TASK_STATUSES: readonly TaskStatus[] = [
  "pending",
  "in_progress",
  "blocked",
  "completed",
];

export function clampTaskProgress(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export interface TaskLifecycleState {
  status: TaskStatus;
  progress: number;
  completed_at: string | null;
  blocked_reason: string | null;
}

export interface TaskLifecyclePatch {
  status?: TaskStatus;
  progress?: number;
  blocked_reason?: string | null;
}

/**
 * Resolve consistent task status, percentage progress, completed_at, and blocked_reason
 * when either status or progress (or both) are updated.
 */
export function resolveTaskTransition(
  current: TaskLifecycleState,
  patch: TaskLifecyclePatch,
  nowIso: string = new Date().toISOString()
): TaskLifecycleState {
  const hasStatus =
    patch.status !== undefined && VALID_TASK_STATUSES.includes(patch.status);
  const clampedPatchProgress =
    patch.progress !== undefined ? clampTaskProgress(patch.progress) : null;
  const hasProgress = clampedPatchProgress !== null;

  const baseProgress = clampTaskProgress(current.progress) ?? 0;
  let nextStatus: TaskStatus = hasStatus ? patch.status! : current.status;
  let nextProgress: number = hasProgress ? clampedPatchProgress! : baseProgress;
  let nextCompletedAt: string | null = current.completed_at;
  let nextBlockedReason: string | null =
    patch.blocked_reason !== undefined
      ? patch.blocked_reason?.trim() || null
      : current.blocked_reason;

  if (hasStatus) {
    if (nextStatus === "completed") {
      nextProgress = 100;
      nextCompletedAt = current.completed_at || nowIso;
      nextBlockedReason = null;
    } else if (nextStatus === "pending") {
      if (!hasProgress) nextProgress = 0;
      nextCompletedAt = null;
      nextBlockedReason = null;
    } else if (nextStatus === "in_progress") {
      if (!hasProgress) {
        if (current.status === "completed") {
          nextProgress = 50;
        } else if (baseProgress === 0) {
          nextProgress = 10;
        }
      }
      if (nextProgress >= 100) nextProgress = 95;
      nextCompletedAt = null;
      nextBlockedReason = null;
    } else if (nextStatus === "blocked") {
      if (!hasProgress && current.status === "completed") {
        nextProgress = 50;
      }
      if (nextProgress >= 100) nextProgress = 95;
      nextCompletedAt = null;
    }
  } else if (hasProgress) {
    if (nextProgress === 100) {
      nextStatus = "completed";
      nextCompletedAt = current.completed_at || nowIso;
      nextBlockedReason = null;
    } else if (nextProgress === 0 && current.status === "completed") {
      nextStatus = "pending";
      nextCompletedAt = null;
      nextBlockedReason = null;
    } else if (
      nextProgress > 0 &&
      nextProgress < 100 &&
      (current.status === "pending" || current.status === "completed")
    ) {
      nextStatus = "in_progress";
      nextCompletedAt = null;
      nextBlockedReason = null;
    } else if (nextProgress > 0 && nextProgress < 100 && current.status === "blocked") {
      nextCompletedAt = null;
    }
  }

  return {
    status: nextStatus,
    progress: nextProgress,
    completed_at: nextCompletedAt,
    blocked_reason: nextBlockedReason,
  };
}
