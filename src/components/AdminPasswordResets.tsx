"use client";

import { useEffect, useState } from "react";
import { Button, Badge } from "@/components/ui";
import { StatusBadge } from "@/components/StatusBadge";

interface ResetRequest {
  id: string;
  email: string;
  status: string;
  created_at: string;
  expires_at: string | null;
  requested_by_user_id: string | null;
  admin_action_by: string | null;
  admin_action_at: string | null;
  admin_notes: string | null;
}

const FILTER_CHIPS: Array<[string, string]> = [
  ["all", "All"],
  ["pending", "Pending"],
  ["approved", "Approved"],
  ["rejected", "Rejected"],
  ["fulfilled", "Fulfilled"],
  ["expired", "Expired"],
];

async function queryResetRequests(filter: string): Promise<ResetRequest[]> {
  const url = new URL("/api/auth/reset-requests", window.location.origin);
  url.searchParams.set("status", filter === "all" ? "" : filter);
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to load requests");
  const data = await res.json();
  return data.requests || [];
}

export function AdminPasswordResets() {
  const [requests, setRequests] = useState<ResetRequest[]>([]);
  const [filter, setFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    title: string;
    detail: string;
    copyText?: string;
  } | null>(null);
  const [copiedBanner, setCopiedBanner] = useState(false);
  const [fulfillTarget, setFulfillTarget] = useState<ResetRequest | null>(null);
  const [tempPassword, setTempPassword] = useState("");
  const [fulfillBusy, setFulfillBusy] = useState(false);

  function generateTempPassword() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%";
    let out = "";
    for (let i = 0; i < 12; i++) {
      out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return out;
  }

  async function reloadRequests() {
    setLoading(true);
    try {
      const data = await queryResetRequests(filter);
      setRequests(data);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load reset requests");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    queryResetRequests(filter)
      .then((data) => {
        if (!active) return;
        setRequests(data);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load reset requests");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filter]);

  async function review(requestId: string, action: "approve" | "reject") {
    const notes = window.prompt(
      action === "reject" ? "Reason for rejection:" : "Approval notes (optional):"
    );
    if (notes === null) return; // user cancelled

    try {
      const res = await fetch("/api/auth/reset-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, action, notes: notes || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Review failed");
      }
      if (action === "approve" && data.resetPath) {
        const fullLink = `${window.location.origin}${data.resetPath}`;
        setActionBanner({
          title: `Reset Request Approved for ${data.email}`,
          detail: data.telegramSent
            ? "Reset link sent to the employee via Telegram. You can also copy it below:"
            : "Employee has no Telegram linked — copy and share this 24-hour reset link directly:",
          copyText: fullLink,
        });
        setCopiedBanner(false);
      } else if (action === "reject") {
        setActionBanner({
          title: `Reset Request Rejected for ${data.email}`,
          detail: "The request was denied and cannot be used to sign in.",
        });
      }
      await reloadRequests();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Review failed");
    }
  }

  async function submitDirectFulfill(e: React.FormEvent) {
    e.preventDefault();
    if (!fulfillTarget) return;
    const clean = tempPassword.trim();
    if (clean.length < 8) {
      alert("Temporary password must be at least 8 characters long.");
      return;
    }

    setFulfillBusy(true);
    try {
      const res = await fetch("/api/auth/reset-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: fulfillTarget.id,
          action: "fulfill",
          newPassword: clean,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update password");
      }
      setActionBanner({
        title: `Password Reset for ${fulfillTarget.email}`,
        detail: "Password updated and active sessions signed out. Share these temporary credentials privately:",
        copyText: `Yetaf Holding Portal Login: ${window.location.origin}/login\nEmail: ${fulfillTarget.email}\nTemporary Password: ${clean}\nPlease change your password in Profile after signing in.`,
      });
      setCopiedBanner(false);
      setFulfillTarget(null);
      setTempPassword("");
      await reloadRequests();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Password update failed");
    } finally {
      setFulfillBusy(false);
    }
  }

  const filtered = filter === "all" ? requests : requests.filter((r) => r.status === filter);
  const pendingCount = requests.filter((r) => r.status === "pending").length;

  const statusColors: Record<string, string> = {
    pending: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20",
    approved: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20",
    rejected: "bg-destructive/10 text-destructive border-destructive/20",
    expired: "bg-muted text-muted-foreground border-muted",
    fulfilled: "bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border-emerald-500/20",
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-foreground font-display">
            Password Reset Requests
          </h2>
          <p className="text-xs text-muted-foreground">
            Review and approve or deny user password reset requests.
          </p>
        </div>
        {pendingCount > 0 && (
          <Badge variant="destructive" size="sm">
            {pendingCount} Pending
          </Badge>
        )}
      </div>

      {/* Action Result Banner (Reset link or temporary password) */}
      {actionBanner && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-emerald-900 dark:text-emerald-300">
                {actionBanner.title}
              </p>
              <p className="text-xs text-emerald-800/90 dark:text-emerald-200 mt-0.5">
                {actionBanner.detail}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActionBanner(null)}
              className="text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:underline"
            >
              &times; Close
            </button>
          </div>
          {actionBanner.copyText && (
            <div className="space-y-2">
              <pre className="rounded-lg border border-border bg-card p-2.5 text-[11px] font-mono text-foreground whitespace-pre-wrap break-all">
                {actionBanner.copyText}
              </pre>
              <Button
                variant="brand"
                size="xs"
                onClick={() => {
                  navigator.clipboard.writeText(actionBanner.copyText!);
                  setCopiedBanner(true);
                  setTimeout(() => setCopiedBanner(false), 2500);
                }}
              >
                {copiedBanner ? "Copied!" : "Copy to Clipboard"}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Filter chips */}
      <div className="flex flex-wrap gap-2">
        {FILTER_CHIPS.map(([value, label]) => {
          const chipColor = statusColors[value] || "";
          return (
            <Button
              key={value}
              variant={filter === value ? "brand" : "outline"}
              size="sm"
              onClick={() => {
                if (filter !== value) {
                  setLoading(true);
                  setFilter(value);
                }
              }}
              className={`text-xs ${chipColor}`}
            >
              {label}
            </Button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex h-64 items-center justify-center text-muted-foreground">
          Loading requests…
        </div>
      ) : error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          {error}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center">
          <p className="text-sm text-muted-foreground">
            No {filter === "all" ? "reset requests" : filter} requests found.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/60 text-muted-foreground font-semibold uppercase tracking-wider">
              <tr>
                <th className="p-4">Email</th>
                <th className="p-4">Status</th>
                <th className="p-4">Requested</th>
                <th className="p-4">Expires</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filtered.map((r) => (
                <tr
                  key={r.id}
                  className="hover:bg-muted/30 transition-colors align-top"
                >
                  <td className="p-4">
                    <span className="text-foreground font-medium truncate max-w-[200px] block">
                      {r.email}
                    </span>
                    {r.requested_by_user_id && (
                      <span className="text-[10px] text-muted-foreground mt-0.5 block">
                        User ID: {r.requested_by_user_id}
                      </span>
                    )}
                  </td>
                  <td className="p-4">
                    <StatusBadge status={r.status} size="sm" />
                  </td>
                  <td className="p-4 text-muted-foreground font-mono tabular-nums">
                    {new Date(r.created_at).toLocaleString()}
                  </td>
                  <td className="p-4 text-muted-foreground font-mono tabular-nums">
                    {r.expires_at ? new Date(r.expires_at).toLocaleString() : "—"}
                  </td>
                  <td className="p-4 text-right">
                    {r.status === "pending" ? (
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => review(r.id, "approve")}
                          className="text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/5"
                        >
                          Approve &amp; Send Link
                        </Button>
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => {
                            setFulfillTarget(r);
                            setTempPassword(generateTempPassword());
                          }}
                          className="text-amber-700 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/5"
                        >
                          Set Password
                        </Button>
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => review(r.id, "reject")}
                          className="text-destructive border-destructive/30 hover:bg-destructive/5"
                        >
                          Reject
                        </Button>
                      </div>
                    ) : r.status === "approved" && r.requested_by_user_id ? (
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => {
                            setFulfillTarget(r);
                            setTempPassword(generateTempPassword());
                          }}
                          className="text-amber-700 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/5"
                        >
                          Set Password Now
                        </Button>
                      </div>
                    ) : (
                      <span className="text-[10px] text-muted-foreground">
                        {r.status.charAt(0).toUpperCase() + r.status.slice(1)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {fulfillTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-2xl space-y-4">
            <div>
              <h3 className="font-display text-base font-bold text-foreground">
                Set Temporary Password
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Resetting access for <strong>{fulfillTarget.email}</strong>. Existing sessions will be signed out immediately.
              </p>
            </div>
            <form onSubmit={submitDirectFulfill} className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-foreground">
                    New Password (min 8 chars)
                  </label>
                  <button
                    type="button"
                    onClick={() => setTempPassword(generateTempPassword())}
                    className="text-[11px] font-semibold text-brand hover:underline"
                  >
                    Generate Strong
                  </button>
                </div>
                <input
                  type="text"
                  required
                  minLength={8}
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  className="w-full rounded-lg border border-border bg-card px-3 py-2 font-mono text-xs text-foreground focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                />
              </div>
              <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setFulfillTarget(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="brand" size="sm" disabled={fulfillBusy}>
                  {fulfillBusy ? "Updating..." : "Update Password"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
