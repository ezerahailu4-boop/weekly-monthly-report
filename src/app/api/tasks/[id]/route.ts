import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { notifyTaskAssigneeViaTelegram } from "@/lib/telegram";
import { createNotification, recordActivity } from "@/lib/activity";
import {
  clampTaskProgress,
  resolveTaskTransition,
  VALID_TASK_STATUSES,
} from "@/lib/taskLifecycle";
import {
  canUserAccessTask,
  fetchTaskById,
  fetchTaskComments,
} from "@/lib/taskQueries";
import type { TaskStatus } from "@/types/task";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const rows = await sql`
    SELECT t.id, t.assigned_to, u.company_id as assignee_company_id
    FROM tasks t
    JOIN users u ON t.assigned_to = u.id
    WHERE t.id = ${id}
    LIMIT 1;
  `;

  if (rows.length === 0) {
    return NextResponse.json({ error: "Task not found." }, { status: 404 });
  }

  const access = canUserAccessTask(user, {
    assigned_to: String(rows[0].assigned_to),
    assignee_company_id: rows[0].assignee_company_id
      ? String(rows[0].assignee_company_id)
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

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const existingRows = await sql`
    SELECT t.id, t.assigned_to, t.assigned_by, t.status, t.progress, t.blocked_reason,
           t.title, t.description, t.priority,
           to_char(t.due_date, 'YYYY-MM-DD') as due_date, t.completion_note, t.completed_at,
           u.company_id as assignee_company_id
    FROM tasks t
    JOIN users u ON t.assigned_to = u.id
    WHERE t.id = ${id} LIMIT 1;
  `;

  if (existingRows.length === 0) {
    return NextResponse.json({ error: "Task not found." }, { status: 404 });
  }

  const existing = existingRows[0];
  const access = canUserAccessTask(user, {
    assigned_to: String(existing.assigned_to),
    assignee_company_id: existing.assignee_company_id
      ? String(existing.assignee_company_id)
      : null,
  });

  if (!access.allowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { isPrivileged } = access;

  try {
    const body = await request.json();

    if (body.action === "resend_telegram") {
      if (!isPrivileged) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const origin = new URL(request.url).origin;
      let telegramResult: { sent: boolean; error?: string } = { sent: false };
      try {
        telegramResult = await notifyTaskAssigneeViaTelegram({
          taskId: id,
          portalOrigin: process.env.NEXT_PUBLIC_APP_URL || origin,
        });
      } catch (err) {
        console.error("Telegram task notification failed:", {
          taskId: id,
          error: err instanceof Error ? err.message : String(err),
        });
        telegramResult = {
          sent: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }

      const task = await fetchTaskById(id);
      return NextResponse.json({
        success: telegramResult.sent,
        task,
        telegram: telegramResult,
        error: telegramResult.error,
      });
    }

    const currStatus = String(existing.status) as TaskStatus;
    const currProgress = Number(existing.progress ?? 0);
    const currCompletedAt = existing.completed_at
      ? typeof existing.completed_at === "string"
        ? existing.completed_at
        : existing.completed_at.toISOString()
      : null;
    const currBlockedReason = existing.blocked_reason
      ? String(existing.blocked_reason)
      : null;

    const requestedStatus =
      body.status && VALID_TASK_STATUSES.includes(body.status)
        ? (body.status as TaskStatus)
        : undefined;
    const requestedProgress =
      body.progress !== undefined
        ? clampTaskProgress(body.progress) ?? undefined
        : undefined;
    const requestedBlockedReason =
      body.blocked_reason !== undefined
        ? body.blocked_reason === null
          ? null
          : String(body.blocked_reason)
        : undefined;

    const lifecycle = resolveTaskTransition(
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

    const nextNote =
      body.completion_note !== undefined
        ? String(body.completion_note).trim() || null
        : existing.completion_note;

    // Non-admins can only update status, progress, blocked_reason, and completion_note
    const nextTitle =
      isPrivileged && typeof body.title === "string" && body.title.trim()
        ? body.title.trim()
        : existing.title;
    const nextDescription =
      isPrivileged && typeof body.description === "string"
        ? body.description.trim()
        : existing.description;
    const nextPriority =
      isPrivileged &&
      body.priority &&
      ["low", "medium", "high", "urgent"].includes(body.priority)
        ? body.priority
        : existing.priority;
    const nextDueDate =
      isPrivileged && body.due_date !== undefined
        ? typeof body.due_date === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(body.due_date.trim())
          ? body.due_date.trim()
          : null
        : existing.due_date;

    let nextAssignedTo = String(existing.assigned_to);
    if (
      isPrivileged &&
      typeof body.assigned_to === "string" &&
      body.assigned_to.trim() &&
      body.assigned_to.trim() !== nextAssignedTo
    ) {
      const candidateId = body.assigned_to.trim();
      const targetUserRows =
        user.role === "super_admin"
          ? await sql`SELECT id, full_name FROM users WHERE id = ${candidateId} LIMIT 1;`
          : await sql`SELECT id, full_name FROM users WHERE id = ${candidateId} AND company_id = ${user.company_id} LIMIT 1;`;
      if (targetUserRows.length === 0) {
        return NextResponse.json(
          { error: "Selected assignee does not exist in your company." },
          { status: 404 }
        );
      }
      nextAssignedTo = candidateId;
    }

    await sql`
      UPDATE tasks
      SET title = ${nextTitle},
          description = ${nextDescription},
          assigned_to = ${nextAssignedTo},
          priority = ${nextPriority},
          due_date = ${nextDueDate},
          status = ${lifecycle.status},
          progress = ${lifecycle.progress},
          blocked_reason = ${lifecycle.blocked_reason},
          completion_note = ${nextNote},
          completed_at = ${lifecycle.completed_at},
          updated_at = now()
      WHERE id = ${id};
    `;

    const statusChanged = lifecycle.status !== currStatus;
    const progressChanged = lifecycle.progress !== currProgress;
    const reassigned = nextAssignedTo !== String(existing.assigned_to);
    const updateNote =
      typeof body.update_note === "string" ? body.update_note.trim() : "";

    if (statusChanged || progressChanged || updateNote || reassigned) {
      const parts: string[] = [];
      if (reassigned) {
        parts.push("Reassigned task to a new owner");
      }
      if (statusChanged) {
        parts.push(`Status changed to ${lifecycle.status.replace("_", " ")}`);
      }
      if (progressChanged) {
        parts.push(`Progress updated from ${currProgress}% to ${lifecycle.progress}%`);
      }
      if (lifecycle.status === "blocked" && lifecycle.blocked_reason) {
        parts.push(`Blocker: ${lifecycle.blocked_reason}`);
      }
      if (updateNote) {
        parts.push(updateNote);
      } else if (lifecycle.status === "completed" && nextNote && statusChanged) {
        parts.push(nextNote);
      }

      if (parts.length > 0) {
        const kind = statusChanged
          ? "status_change"
          : progressChanged
            ? "progress_update"
            : "comment";
        await sql`
          INSERT INTO task_comments (
            task_id, user_id, message, progress_snapshot, status_snapshot, kind
          )
          VALUES (
            ${id},
            ${user.id},
            ${parts.join(" · ")},
            ${lifecycle.progress},
            ${lifecycle.status},
            ${kind}
          );
        `;
      }
    }

    if (statusChanged || progressChanged) {
      await recordActivity({
        actorId: user.id,
        action: `updated task to ${lifecycle.status.replace("_", " ")} (${lifecycle.progress}%)`,
        entityType: "task",
        entityId: id,
        details: {
          previousStatus: currStatus,
          status: lifecycle.status,
          previousProgress: currProgress,
          progress: lifecycle.progress,
        },
      });
    }

    if (reassigned && nextAssignedTo !== user.id) {
      await createNotification({
        userId: nextAssignedTo,
        title: "Task assigned to you",
        message: `${user.full_name || "Management"} assigned you: ${nextTitle}`,
        href: "/tasks",
        kind: "info",
      });
    }

    if (
      statusChanged &&
      existing.assigned_by &&
      String(existing.assigned_by) !== user.id
    ) {
      if (lifecycle.status === "completed") {
        await createNotification({
          userId: String(existing.assigned_by),
          title: "Task completed",
          message: `${user.full_name || "Assignee"} completed: ${nextTitle}`,
          href: "/tasks",
          kind: "success",
        });
      } else if (lifecycle.status === "blocked") {
        await createNotification({
          userId: String(existing.assigned_by),
          title: "Task blocked",
          message: `${user.full_name || "Assignee"} marked "${nextTitle}" as blocked${
            lifecycle.blocked_reason ? `: ${lifecycle.blocked_reason}` : ""
          }`,
          href: "/tasks",
          kind: "warning",
        });
      }
    }

    const task = await fetchTaskById(id);
    return NextResponse.json({ success: true, task });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Database error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (user.role !== "admin" && user.role !== "super_admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;

  try {
    if (user.role !== "super_admin") {
      const existing = await sql`
        SELECT u.company_id as assignee_company_id
        FROM tasks t
        JOIN users u ON t.assigned_to = u.id
        WHERE t.id = ${id}
        LIMIT 1;
      `;
      if (existing.length === 0) {
        return NextResponse.json({ error: "Task not found." }, { status: 404 });
      }
      if (existing[0].assignee_company_id !== user.company_id) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }
    await sql`DELETE FROM tasks WHERE id = ${id};`;
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Database error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
