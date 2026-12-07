import { sql } from "@/lib/db";
import type { FileAttachmentMeta } from "@/types/directive";
import type {
  TaskCommentKind,
  TaskCommentRow,
  TaskPriority,
  TaskRow,
  TaskStatus,
} from "@/types/task";

function toIsoString(val: unknown): string | null {
  if (!val) return null;
  if (typeof val === "string") return val;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "object" && "toISOString" in val) {
    return (val as { toISOString: () => string }).toISOString();
  }
  return String(val);
}

export function mapTaskRow(t: Record<string, unknown>): TaskRow {
  const status = (t.status as TaskStatus) || "pending";
  const rawProgress = typeof t.progress === "number" ? t.progress : Number(t.progress ?? 0);
  const progress = Number.isFinite(rawProgress)
    ? Math.max(0, Math.min(100, Math.round(rawProgress)))
    : status === "completed"
      ? 100
      : 0;

  return {
    id: String(t.id),
    title: String(t.title || ""),
    description: String(t.description || ""),
    assigned_to: String(t.assigned_to),
    assigned_by: t.assigned_by ? String(t.assigned_by) : null,
    directive_id: t.directive_id ? String(t.directive_id) : null,
    directive_ref: t.directive_ref ? String(t.directive_ref) : null,
    directive_title: t.directive_title ? String(t.directive_title) : null,
    status,
    priority: (t.priority as TaskPriority) || "medium",
    progress: status === "completed" ? 100 : progress,
    blocked_reason: t.blocked_reason ? String(t.blocked_reason) : null,
    comment_count:
      typeof t.comment_count === "number"
        ? t.comment_count
        : Number(t.comment_count ?? 0),
    due_date: t.due_date ? String(t.due_date) : null,
    completion_note: t.completion_note ? String(t.completion_note) : null,
    completed_at: toIsoString(t.completed_at),
    telegram_notified_at: toIsoString(t.telegram_notified_at),
    telegram_error: t.telegram_error ? String(t.telegram_error) : null,
    created_at: toIsoString(t.created_at) || "",
    updated_at: toIsoString(t.updated_at) || "",
    assignee_name: t.assignee_name ? String(t.assignee_name) : null,
    assignee_email: t.assignee_email ? String(t.assignee_email) : null,
    assignee_department: t.assignee_department ? String(t.assignee_department) : null,
    assignee_telegram_chat_id: t.assignee_telegram_chat_id
      ? String(t.assignee_telegram_chat_id)
      : null,
    assigned_by_name: t.assigned_by_name ? String(t.assigned_by_name) : null,
  };
}

export function mapTaskCommentRow(c: Record<string, unknown>): TaskCommentRow {
  return {
    id: String(c.id),
    task_id: String(c.task_id),
    user_id: String(c.user_id),
    author_name: String(c.author_name || "Team Member"),
    author_role: (c.author_role as TaskCommentRow["author_role"]) || "employee",
    author_department: c.author_department ? String(c.author_department) : null,
    message: String(c.message || ""),
    attachment:
      c.attachment && typeof c.attachment === "object"
        ? (c.attachment as FileAttachmentMeta)
        : null,
    progress_snapshot:
      c.progress_snapshot !== null && c.progress_snapshot !== undefined
        ? Number(c.progress_snapshot)
        : null,
    status_snapshot: c.status_snapshot ? (String(c.status_snapshot) as TaskStatus) : null,
    kind: (c.kind as TaskCommentKind) || "comment",
    created_at: toIsoString(c.created_at) || "",
  };
}

export async function fetchTaskById(id: string): Promise<TaskRow | null> {
  const rows = await sql`
    SELECT t.id, t.title, t.description, t.assigned_to, t.assigned_by, t.directive_id,
           t.status, t.priority, t.progress, t.blocked_reason,
           to_char(t.due_date, 'YYYY-MM-DD') as due_date,
           t.completion_note, t.completed_at, t.telegram_notified_at, t.telegram_error,
           t.created_at, t.updated_at,
           u.full_name as assignee_name, u.email as assignee_email,
           u.department as assignee_department, u.telegram_chat_id as assignee_telegram_chat_id,
           ab.full_name as assigned_by_name,
           d.reference_code as directive_ref, d.title as directive_title,
           (SELECT COUNT(*)::int FROM task_comments tc WHERE tc.task_id = t.id) as comment_count
    FROM tasks t
    JOIN users u ON t.assigned_to = u.id
    LEFT JOIN users ab ON t.assigned_by = ab.id
    LEFT JOIN directives d ON t.directive_id = d.id
    WHERE t.id = ${id}
    LIMIT 1;
  `;
  if (rows.length === 0) return null;
  return mapTaskRow(rows[0] as Record<string, unknown>);
}

export async function fetchTaskComments(taskId: string): Promise<TaskCommentRow[]> {
  const rows = await sql`
    SELECT c.id, c.task_id, c.user_id, c.message, c.attachment,
           c.progress_snapshot, c.status_snapshot, c.kind, c.created_at,
           u.full_name as author_name, u.role as author_role, u.department as author_department
    FROM task_comments c
    JOIN users u ON c.user_id = u.id
    WHERE c.task_id = ${taskId}
    ORDER BY c.created_at ASC;
  `;
  return rows.map((r) => mapTaskCommentRow(r as Record<string, unknown>));
}

export function canUserAccessTask(
  user: { id: string; role: string; company_id: string | null },
  task: { assigned_to: string; assignee_company_id?: string | null }
): { allowed: boolean; isPrivileged: boolean; isAssignee: boolean } {
  const isSuperAdmin = user.role === "super_admin";
  const isPrivileged =
    isSuperAdmin ||
    (user.role === "admin" && task.assignee_company_id === user.company_id);
  const isAssignee = task.assigned_to === user.id;
  return {
    allowed: isPrivileged || isAssignee,
    isPrivileged,
    isAssignee,
  };
}
