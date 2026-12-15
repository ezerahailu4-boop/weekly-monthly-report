"use client";

import { useState } from "react";
import { IconMessageSquare, IconSend } from "./Icons";

export interface ReportCommentRow {
  id: string;
  user_id: string | null;
  message: string;
  created_at: string;
  author_name: string | null;
  author_role: string | null;
  author_department: string | null;
}

export function ReportCommentsSection({
  reportId,
  initialComments,
  canComment = true,
}: {
  reportId: string;
  initialComments: ReportCommentRow[];
  canComment?: boolean;
}) {
  const [comments, setComments] = useState<ReportCommentRow[]>(initialComments);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submitComment(e: React.FormEvent) {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    setSending(true);
    setErr(null);

    try {
      const res = await fetch(`/api/reports/${reportId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: clean }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErr(data.error || "Could not post comment.");
      } else if (data.comment) {
        setComments((prev) => [...prev, data.comment]);
        setText("");
      }
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : "Network error");
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      className="rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5 space-y-4 no-print"
      aria-labelledby="report-comments-title"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <IconMessageSquare size={16} className="text-brand" />
          <div>
            <h2 id="report-comments-title" className="text-sm font-bold text-foreground">
              Review &amp; Revision Discussion
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Exchange feedback between management and the report author.
            </p>
          </div>
        </div>
        <span className="rounded-full bg-muted px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">
          {comments.length} {comments.length === 1 ? "comment" : "comments"}
        </span>
      </div>

      {comments.length > 0 ? (
        <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
          {comments.map((c) => (
            <div
              key={c.id}
              className="rounded-xl border border-border/80 bg-muted/30 p-3 text-xs space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground">
                  {c.author_name || "Portal User"}{" "}
                  <span className="font-normal text-[10px] uppercase text-muted-foreground">
                    · {c.author_role === "super_admin" ? "Direction" : c.author_role === "admin" ? "Admin" : "Staff"}
                  </span>
                </span>
                <span className="text-[10px] text-muted-foreground font-mono" suppressHydrationWarning>
                  {new Date(c.created_at).toLocaleString()}
                </span>
              </div>
              <p className="text-foreground/90 whitespace-pre-wrap leading-relaxed">{c.message}</p>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          No comments yet. Use this thread for clarification or revision follow-ups.
        </p>
      )}

      {canComment && <form onSubmit={submitComment} className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add a comment or revision response..."
          className="flex-1 rounded-xl border border-border bg-card px-3.5 py-2 text-xs text-foreground placeholder:text-muted-foreground/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          <IconSend size={13} />
          {sending ? "Sending..." : "Post Comment"}
        </button>
      </form>}
      {err && <p className="text-xs text-destructive">{err}</p>}
    </section>
  );
}
