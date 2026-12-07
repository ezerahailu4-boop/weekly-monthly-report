import type { FileAttachmentMeta } from "./directive";

export type TaskStatus = "pending" | "in_progress" | "blocked" | "completed";
export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type TaskCommentKind = "comment" | "progress_update" | "status_change";

export interface TaskRow {
  id: string;
  title: string;
  description: string;
  assigned_to: string;
  assigned_by: string | null;
  directive_id?: string | null;
  directive_ref?: string | null;
  directive_title?: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  progress: number;
  blocked_reason?: string | null;
  comment_count?: number;
  due_date: string | null;
  completion_note: string | null;
  completed_at: string | null;
  telegram_notified_at: string | null;
  telegram_error: string | null;
  created_at: string;
  updated_at: string;
  assignee_name?: string | null;
  assignee_email?: string | null;
  assignee_department?: string | null;
  assignee_telegram_chat_id?: string | null;
  assigned_by_name?: string | null;
}

export interface TaskCommentRow {
  id: string;
  task_id: string;
  user_id: string;
  author_name: string;
  author_role: "employee" | "admin" | "super_admin";
  author_department: string | null;
  message: string;
  attachment: FileAttachmentMeta | null;
  progress_snapshot: number | null;
  status_snapshot: TaskStatus | null;
  kind: TaskCommentKind;
  created_at: string;
}
