import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { createNotification, recordActivity } from "@/lib/activity";
import { clampTaskProgress, resolveTaskTransition, VALID_TASK_STATUSES } from "@/lib/taskLifecycle";
import { canUserAccessTask, fetchTaskById, fetchTaskComments } from "@/lib/taskQueries";
import type { FileAttachmentMeta } from "@/types/directive";
import type { TaskCommentKind, TaskStatus } from "@/types/task";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  const taskCheck = await sql`
    SELECT t.id, t.assigned_to, u.company_id as assignee_company_id
    FROM tasks t
    JOIN users u ON t.assigned_to = u.id
    WHERE t.id = ${id}
    LIMIT 1;
  `;

  if (taskCheck.length === 0) {
    return NextResponse.json({ error: "Task not found." }, { status: 404 });
  }

  const access = canUserAccessTask(user, {
    assigned_to: String(taskCheck[0].assigned_to),
    assignee_company_id: taskCheck[0].assignee_company_id
      ? String(taskCheck[0].assignee_company_id)
      : null,
  });
  if (!access.allowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [task, comments] = await Promise.all([
    fetchTaskById(id),
    fetchTaskComments(id),
  ]);

  return NextResponse.json({ success: true, task, comments });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const body = await request.json();
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const attachment: FileAttachmentMeta | null =
      body.attachment && typeof body.attachment === "object" ? body.attachment : null;

    const existingRows = await sql`
      SELECT t.id, t.title, t.assigned_to, t.assigned_by, t.status, t.progress,
             t.completed_at, t.blocked_reason, u.company_id as assignee_company_id
      FROM tasks t
      JOIN users u ON t.assigned_to = u.id
      WHERE t.id = ${id}
      LIMIT 1;
    `;

    if (existingRows.length === 0) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    const curr = existingRows[0];
    const access = canUserAccessTask(user, {
      assigned_to: String(curr.assigned_to),
      assignee_company_id: curr.assignee_company_id
        ? String(curr.assignee_company_id)
        : null,
    });
    if (!access.allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const requestedStatus =
      body.status && VALID_TASK_STATUSES.includes(body.status)
        ? (body.status as TaskStatus)
        : undefined;
    const requestedProgress =
      body.progress !== undefined ? clampTaskProgress(body.progress) ?? undefined : undefined;
    const requestedBlockedReason =
      body.blocked_reason !== undefined
        ? body.blocked_reason === null
          ? null
          : String(body.blocked_reason)
        : undefined;

    const hasLifecycleChange =
      requestedStatus !== undefined ||
      requestedProgress !== undefined ||
      requestedBlockedReason !== undefined;

    if (!message && !attachment && !hasLifecycleChange) {
      return NextResponse.json(
        { error: "Message, attachment, or progress update is required." },
        { status: 400 }
      );
    }

    const currStatus = String(curr.status) as TaskStatus;
    const currProgress = Number(curr.progress ?? 0);
    const currCompletedAt = curr.completed_at
      ? typeof curr.completed_at === "string"
        ? curr.completed_at
        : curr.completed_at.toISOString()
      : null;
    const currBlockedReason = curr.blocked_reason ? String(curr.blocked_reason) : null;

    let finalStatus = currStatus;
    let finalProgress = currProgress;
    let kind: TaskCommentKind = "comment";
    let commentText = message || "(Attached file)";

    if (hasLifecycleChange) {
      const resolved = resolveTaskTransition(
        {
          status: currStatus,
          progress: currProgress,
          completed_at: currCompletedAt,
          blocked_reason: currBlockedReason,
        },
        {
          status: requestedStatus,
          progress: requestedProgress,
          blocked_reason: requestedBlockedReason,
        }
      );

      finalStatus = resolved.status;
      finalProgress = resolved.progress;

      await sql`
        UPDATE tasks
        SET status = ${resolved.status},
            progress = ${resolved.progress},
            completed_at = ${resolved.completed_at},
            blocked_reason = ${resolved.blocked_reason},
            updated_at = now()
        WHERE id = ${id};
      `;

      const statusChanged = resolved.status !== currStatus;
      const progressChanged = resolved.progress !== currProgress;
      if (statusChanged) kind = "status_change";
      else if (progressChanged) kind = "progress_update";

      if (!message && !attachment) {
        const parts: string[] = [];
        if (statusChanged) {
          parts.push(`Status set to ${resolved.status.replace("_", " ")}`);
        }
        if (progressChanged) {
          parts.push(`Progress updated from ${currProgress}% to ${resolved.progress}%`);
        }
        if (resolved.status === "blocked" && resolved.blocked_reason) {
          parts.push(`Reason: ${resolved.blocked_reason}`);
        }
        commentText = parts.join(" · ") || "Task updated";
      }
    }

    await sql`
      INSERT INTO task_comments (
        task_id, user_id, message, attachment, progress_snapshot, status_snapshot, kind
      )
      VALUES (
        ${id},
        ${user.id},
        ${commentText},
        ${attachment ? JSON.stringify(attachment) : null}::jsonb,
        ${finalProgress},
        ${finalStatus},
        ${kind}
      );
    `;

    await recordActivity({
      actorId: user.id,
      action:
        kind === "comment"
          ? "commented on task"
          : `updated task (${finalStatus.replace("_", " ")}, ${finalProgress}%)`,
      entityType: "task",
      entityId: id,
      details: { status: finalStatus, progress: finalProgress },
    });

    // Notify the other party (assignee <-> assigner)
    const notifyTarget =
      user.id === String(curr.assigned_to)
        ? curr.assigned_by
          ? String(curr.assigned_by)
          : null
        : String(curr.assigned_to);

    if (notifyTarget && notifyTarget !== user.id) {
      await createNotification({
        userId: notifyTarget,
        title:
          finalStatus === "blocked"
            ? "Task marked Blocked"
            : finalStatus === "completed"
              ? "Task completed"
              : "New task update",
        message: `${user.full_name || "Team Member"} on "${String(curr.title)}": ${commentText.slice(0, 120)}`,
        href: "/tasks",
        kind:
          finalStatus === "blocked"
            ? "warning"
            : finalStatus === "completed"
              ? "success"
              : "info",
      });
    }

    const [task, comments] = await Promise.all([
      fetchTaskById(id),
      fetchTaskComments(id),
    ]);

    return NextResponse.json({
      success: true,
      task,
      comments,
      comment: comments[comments.length - 1] ?? null,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Database error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
