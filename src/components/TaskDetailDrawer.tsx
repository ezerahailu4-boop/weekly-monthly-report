"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  IconAlertCircle,
  IconCalendar,
  IconCheck,
  IconCheckCircle,
  IconEdit,
  IconFileText,
  IconMessageSquare,
  IconPaperclip,
  IconSend,
  IconUser,
  IconX,
} from "./Icons";
import { formatDate } from "@/lib/dateUtils";
import type { FileAttachmentMeta } from "@/types/directive";
import type {
  TaskCommentRow,
  TaskPriority,
  TaskRow,
  TaskStatus,
} from "@/types/task";

export interface DrawerAssignableUser {
  id: string;
  full_name: string;
  email: string;
  department: string;
  role: string;
}

const PROGRESS_PRESETS = [0, 25, 50, 75, 100] as const;

const STATUS_META: Record<
  TaskStatus,
  { label: string; badge: string; bar: string }
> = {
  pending: {
    label: "Pending",
    badge: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25",
    bar: "bg-amber-500",
  },
  in_progress: {
    label: "In Progress",
    badge: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25",
    bar: "bg-blue-500",
  },
  blocked: {
    label: "Blocked",
    badge: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25",
    bar: "bg-rose-500",
  },
  completed: {
    label: "Completed",
    badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
    bar: "bg-emerald-500",
  },
};

function initialsFor(name: string): string {
  const parts = (name || "U").trim().split(/\s+/);
  return parts
    .map((p) => p[0] || "")
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

async function fetchCommentsForTask(taskId: string): Promise<TaskCommentRow[]> {
  const res = await fetch(`/api/tasks/${taskId}/comments`);
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw new Error(data.error || "Failed to load task updates.");
  }
  return (data.comments || []) as TaskCommentRow[];
}

export function TaskDetailDrawer({
  task,
  initialMode = "updates",
  canAct,
  isPrivileged,
  users = [],
  onClose,
  onTaskUpdated,
}: {
  task: TaskRow;
  initialMode?: "updates" | "edit";
  canAct: boolean;
  isPrivileged: boolean;
  users?: DrawerAssignableUser[];
  onClose: () => void;
  onTaskUpdated: (updated: TaskRow) => void;
}) {
  const [tab, setTab] = useState<"updates" | "edit">(
    initialMode === "edit" && isPrivileged ? "edit" : "updates"
  );

  // Progress & status controls
  const [progress, setProgress] = useState<number>(task.progress ?? 0);
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [blockedReason, setBlockedReason] = useState<string>(
    task.blocked_reason || ""
  );
  const [progressNote, setProgressNote] = useState<string>("");
  const [savingProgress, setSavingProgress] = useState(false);

  // Edit / Reassign controls (admin / super_admin)
  const [editTitle, setEditTitle] = useState(task.title);
  const [editDescription, setEditDescription] = useState(task.description || "");
  const [editPriority, setEditPriority] = useState<TaskPriority>(task.priority);
  const [editDueDate, setEditDueDate] = useState(task.due_date || "");
  const [editAssignedTo, setEditAssignedTo] = useState(task.assigned_to);
  const [savingEdit, setSavingEdit] = useState(false);

  // Comments & attachments
  const [comments, setComments] = useState<TaskCommentRow[]>([]);
  const [loadingComments, setLoadingComments] = useState(true);
  const [commentText, setCommentText] = useState("");
  const [attachment, setAttachment] = useState<FileAttachmentMeta | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [postingComment, setPostingComment] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetchCommentsForTask(task.id)
      .then((rows) => {
        if (!active) return;
        setComments(rows);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setFeedback({
          type: "err",
          text: err instanceof Error ? err.message : "Failed to load updates.",
        });
      })
      .finally(() => {
        if (active) setLoadingComments(false);
      });
    return () => {
      active = false;
    };
  }, [task.id]);

  function handleSelectPreset(pct: number) {
    setProgress(pct);
    if (pct === 100) {
      setStatus("completed");
    } else if (pct === 0 && status === "completed") {
      setStatus("pending");
    } else if (pct > 0 && pct < 100 && (status === "pending" || status === "completed")) {
      setStatus("in_progress");
    }
  }

  function handleSelectStatus(next: TaskStatus) {
    setStatus(next);
    if (next === "completed") {
      setProgress(100);
    } else if (next === "pending") {
      setProgress(0);
    } else if (next === "in_progress") {
      if (progress === 0) setProgress(10);
      else if (progress >= 100) setProgress(50);
    } else if (next === "blocked" && progress >= 100) {
      setProgress(50);
    }
  }

  async function handleSaveProgress(e: React.FormEvent) {
    e.preventDefault();
    if (!canAct) return;
    if (status === "blocked" && !blockedReason.trim()) {
      setFeedback({
        type: "err",
        text: "Please enter a brief blocker reason so leadership knows what is holding this up.",
      });
      return;
    }

    setSavingProgress(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          progress,
          blocked_reason: status === "blocked" ? blockedReason.trim() : null,
          update_note: progressNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.task) {
        setFeedback({
          type: "err",
          text: data.error || "Could not update task progress.",
        });
        return;
      }

      onTaskUpdated(data.task);
      setProgress(data.task.progress);
      setStatus(data.task.status);
      setBlockedReason(data.task.blocked_reason || "");
      setProgressNote("");
      setFeedback({ type: "ok", text: "Progress & status updated." });

      const freshComments = await fetchCommentsForTask(task.id);
      setComments(freshComments);
    } catch (err: unknown) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Network error",
      });
    } finally {
      setSavingProgress(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!isPrivileged) return;
    if (!editTitle.trim()) {
      setFeedback({ type: "err", text: "Task title cannot be empty." });
      return;
    }

    setSavingEdit(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle.trim(),
          description: editDescription.trim(),
          priority: editPriority,
          due_date: editDueDate || null,
          assigned_to: editAssignedTo,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.task) {
        setFeedback({
          type: "err",
          text: data.error || "Failed to update task details.",
        });
        return;
      }

      onTaskUpdated(data.task);
      setFeedback({ type: "ok", text: "Task details saved." });
      const freshComments = await fetchCommentsForTask(task.id);
      setComments(freshComments);
    } catch (err: unknown) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Network error",
      });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/uploads", { method: "POST", body: fd });
      const data = await res.json();
      if (res.ok && data.file) {
        setAttachment(data.file);
      } else {
        setFeedback({ type: "err", text: data.error || "Upload failed." });
      }
    } catch (err: unknown) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Upload failed.",
      });
    } finally {
      setUploadingFile(false);
      e.target.value = "";
    }
  }

  async function handlePostComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentText.trim() && !attachment) return;
    setPostingComment(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: commentText.trim(),
          attachment,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFeedback({
          type: "err",
          text: data.error || "Could not post comment.",
        });
        return;
      }

      if (data.comments) setComments(data.comments);
      if (data.task) onTaskUpdated(data.task);
      setCommentText("");
      setAttachment(null);
    } catch (err: unknown) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Network error",
      });
    } finally {
      setPostingComment(false);
    }
  }

  const currentMeta = STATUS_META[task.status];
  const draftMeta = STATUS_META[status];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs animate-in fade-in-50"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Task details: ${task.title}`}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-xl flex-col border-l border-border bg-card shadow-2xl"
      >
        {/* Header */}
        <div className="border-b border-border px-5 py-4 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${currentMeta.badge}`}
                >
                  {currentMeta.label}
                </span>
                <span className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">
                  {task.priority}
                </span>
                <span className="inline-flex items-center rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[11px] font-bold tabular-nums text-foreground">
                  {task.progress}%
                </span>
                {task.directive_id && task.directive_ref && (
                  <Link
                    href={`/directives/${task.directive_id}`}
                    className="inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand/10 px-2 py-0.5 text-[10px] font-bold text-brand-700 dark:text-brand-300 hover:bg-brand/20"
                  >
                    Directive {task.directive_ref}
                  </Link>
                )}
              </div>
              <h2 className="font-display text-lg font-bold tracking-tight text-foreground">
                {task.title}
              </h2>
              {task.description && (
                <p className="text-xs text-muted-foreground whitespace-pre-wrap leading-relaxed">
                  {task.description}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close task drawer"
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <IconX size={18} />
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
            <span className="inline-flex items-center gap-1 font-medium text-foreground">
              <IconUser size={12} className="text-muted-foreground" />
              {task.assignee_name || "Staff"}
            </span>
            {task.due_date && (
              <span className="inline-flex items-center gap-1">
                <IconCalendar size={12} />
                Due {task.due_date}
              </span>
            )}
            {task.assigned_by_name && (
              <span>Assigned by {task.assigned_by_name}</span>
            )}
          </div>

          {/* Drawer Tabs */}
          <div className="mt-3 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setTab("updates");
                setFeedback(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === "updates"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted/60 text-muted-foreground hover:text-foreground"
              }`}
            >
              <IconMessageSquare size={13} />
              Progress &amp; Comments ({comments.length})
            </button>
            {isPrivileged && (
              <button
                type="button"
                onClick={() => {
                  setTab("edit");
                  setFeedback(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  tab === "edit"
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted/60 text-muted-foreground hover:text-foreground"
                }`}
              >
                <IconEdit size={13} />
                Edit &amp; Reassign
              </button>
            )}
          </div>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`mx-5 mt-3 rounded-lg border px-3 py-2 text-xs font-medium flex items-center justify-between gap-2 ${
              feedback.type === "ok"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="opacity-70 hover:opacity-100"
            >
              <IconX size={13} />
            </button>
          </div>
        )}

        {/* Body */}
        {tab === "updates" ? (
          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
              {/* Progress & Status Update Card */}
              {canAct && (
                <form
                  onSubmit={handleSaveProgress}
                  className="rounded-xl border border-border bg-muted/25 p-4 space-y-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Progress &amp; Status
                    </span>
                    <span className="font-display text-xl font-extrabold tabular-nums text-foreground">
                      {progress}%
                    </span>
                  </div>

                  {/* Bar */}
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${draftMeta.bar}`}
                      style={{ width: `${progress}%` }}
                    />
                  </div>

                  {/* Range Slider + Presets */}
                  <div className="space-y-2">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      aria-label="Task progress percentage"
                      value={progress}
                      onChange={(e) => handleSelectPreset(Number(e.target.value))}
                      className="w-full accent-primary cursor-pointer"
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      {PROGRESS_PRESETS.map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => handleSelectPreset(pct)}
                          className={`rounded-md border px-2 py-1 text-[11px] font-semibold tabular-nums transition-colors ${
                            progress === pct
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-card text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Status Pills */}
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold text-muted-foreground">
                      Status
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {(
                        ["pending", "in_progress", "blocked", "completed"] as TaskStatus[]
                      ).map((st) => {
                        const active = status === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => handleSelectStatus(st)}
                            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-all ${
                              active
                                ? `${STATUS_META[st].badge} ring-1 ring-current/30`
                                : "border-border bg-card text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {STATUS_META[st].label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Blocker reason when blocked */}
                  {status === "blocked" && (
                    <div>
                      <label className="block text-[11px] font-semibold text-rose-600 dark:text-rose-400 mb-1">
                        Blocker / Issue Reason *
                      </label>
                      <input
                        type="text"
                        value={blockedReason}
                        onChange={(e) => setBlockedReason(e.target.value)}
                        placeholder="e.g. Waiting for vendor invoice or finance sign-off..."
                        className="w-full rounded-lg border border-rose-500/40 bg-card px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-rose-500 focus:outline-none"
                      />
                    </div>
                  )}

                  {/* Optional update note + save */}
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      value={progressNote}
                      onChange={(e) => setProgressNote(e.target.value)}
                      placeholder="Optional update note (logged to timeline)..."
                      className="flex-1 rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-accent focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={savingProgress}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 shrink-0"
                    >
                      <IconCheck size={13} />
                      {savingProgress ? "Saving..." : "Save Update"}
                    </button>
                  </div>
                </form>
              )}

              {/* Activity & Comment Timeline */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Updates &amp; Discussion
                  </h3>
                  <span className="text-[11px] text-muted-foreground">
                    {comments.length} {comments.length === 1 ? "entry" : "entries"}
                  </span>
                </div>

                {loadingComments ? (
                  <div className="space-y-2">
                    <div className="h-14 animate-pulse rounded-xl bg-muted/60" />
                    <div className="h-14 animate-pulse rounded-xl bg-muted/60" />
                  </div>
                ) : comments.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-muted/20 p-6 text-center text-xs text-muted-foreground">
                    No updates or comments yet. Post a progress note or question below.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {comments.map((c) => {
                      const isSystemLog = c.kind !== "comment";
                      if (isSystemLog) {
                        return (
                          <div
                            key={c.id}
                            className="flex items-start gap-2.5 rounded-xl border border-border/70 bg-muted/30 px-3.5 py-2.5 text-xs"
                          >
                            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                              {c.status_snapshot === "completed" ? (
                                <IconCheckCircle size={12} />
                              ) : c.status_snapshot === "blocked" ? (
                                <IconAlertCircle size={12} />
                              ) : (
                                <IconCheck size={12} />
                              )}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-foreground">
                                  {c.author_name}
                                </span>
                                {c.progress_snapshot !== null && (
                                  <span className="rounded-full bg-card border border-border px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-foreground">
                                    {c.progress_snapshot}%
                                  </span>
                                )}
                                <span className="ml-auto text-[10px] text-muted-foreground">
                                  {formatDate(c.created_at)}
                                </span>
                              </div>
                              <p className="mt-0.5 text-muted-foreground whitespace-pre-wrap">
                                {c.message}
                              </p>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={c.id}
                          className="rounded-xl border border-border bg-background/70 p-3.5 space-y-2"
                        >
                          <div className="flex items-center gap-2">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                              {initialsFor(c.author_name)}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-xs font-bold text-foreground">
                                  {c.author_name}
                                </span>
                                <span className="rounded-full bg-muted px-1.5 py-0.5 text-[9px] font-semibold uppercase text-muted-foreground">
                                  {c.author_role === "super_admin"
                                    ? "Direction"
                                    : c.author_role}
                                </span>
                              </div>
                              <p className="text-[10px] text-muted-foreground">
                                {formatDate(c.created_at)}
                              </p>
                            </div>
                          </div>

                          <p className="text-xs text-foreground whitespace-pre-wrap leading-relaxed">
                            {c.message}
                          </p>

                          {c.attachment && (
                            <a
                              href={c.attachment.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
                            >
                              <IconFileText size={12} className="text-muted-foreground" />
                              <span className="truncate max-w-[220px]">
                                {c.attachment.file_name}
                              </span>
                            </a>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Comment Composer */}
            <form
              onSubmit={handlePostComment}
              className="border-t border-border bg-card px-5 py-3.5 space-y-2 shrink-0"
            >
              {attachment && (
                <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 truncate text-foreground">
                    <IconFileText size={12} className="text-muted-foreground" />
                    {attachment.file_name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAttachment(null)}
                    className="text-muted-foreground hover:text-rose-500"
                  >
                    <IconX size={12} />
                  </button>
                </div>
              )}

              <div className="flex items-end gap-2">
                <textarea
                  rows={2}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Write a comment, ask a question, or share an update..."
                  className="flex-1 resize-none rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                />
                <div className="flex flex-col gap-1.5">
                  <label
                    title="Attach file"
                    className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground ${
                      uploadingFile ? "opacity-50 pointer-events-none" : ""
                    }`}
                  >
                    <IconPaperclip size={14} />
                    <input
                      type="file"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={postingComment || (!commentText.trim() && !attachment)}
                    title="Post comment"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-40"
                  >
                    <IconSend size={14} />
                  </button>
                </div>
              </div>
            </form>
          </div>
        ) : (
          /* Edit & Reassign Tab (Admins / Super Admins) */
          <form
            onSubmit={handleSaveEdit}
            className="flex flex-1 flex-col overflow-hidden"
          >
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">
                  Task Title *
                </label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs text-foreground focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">
                  Instructions / Details
                </label>
                <textarea
                  rows={4}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  placeholder="Clarify expected deliverables or context..."
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs text-foreground focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1">
                    Priority
                  </label>
                  <select
                    value={editPriority}
                    onChange={(e) =>
                      setEditPriority(e.target.value as TaskPriority)
                    }
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs text-foreground focus:border-accent focus:outline-none"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs text-foreground focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              {users.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1">
                    Assigned To (Reassign)
                  </label>
                  <select
                    value={editAssignedTo}
                    onChange={(e) => setEditAssignedTo(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs text-foreground focus:border-accent focus:outline-none"
                  >
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.full_name} ({u.department})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-4 shrink-0">
              <button
                type="button"
                onClick={() => setTab("updates")}
                className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                <IconCheck size={13} />
                {savingEdit ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
