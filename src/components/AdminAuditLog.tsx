"use client";

import { useEffect, useState } from "react";
import { IconSearch, IconShield } from "./Icons";
import { Button } from "./ui";

interface AuditLogEntry {
  id: string;
  actor_email: string;
  actor_role: string;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  description: string | null;
  ip_address: string | null;
  created_at: string;
}

const ACTION_OPTIONS = [
  "",
  "login.success",
  "login.failure",
  "login.rate_limited",
  "password.change",
  "user.create",
  "user.update",
  "user.delete",
  "report.create",
  "report.submit",
  "report.review",
  "warning.create",
];

export function AdminAuditLog() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState("");
  const [query, setQuery] = useState("");

  async function queryAuditApi(actionVal: string, qVal: string): Promise<AuditLogEntry[]> {
    const url = new URL("/api/admin/audit", window.location.origin);
    if (actionVal) url.searchParams.set("action", actionVal);
    if (qVal.trim()) url.searchParams.set("q", qVal.trim());
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    return data.logs || [];
  }

  async function fetchLogs(actionVal: string, qVal: string) {
    setLoading(true);
    try {
      setLogs(await queryAuditApi(actionVal, qVal));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    const url = new URL("/api/admin/audit", window.location.origin);
    fetch(url)
      .then((res) => (res.ok ? res.json() : { logs: [] }))
      .then((data) => {
        if (active) setLogs(data.logs || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function exportCsv() {
    const headers = ["Timestamp", "Actor Email", "Role", "Action", "Resource Type", "Resource ID", "Description", "IP"];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      headers.join(","),
      ...logs.map((l) =>
        [
          l.created_at,
          l.actor_email,
          l.actor_role,
          l.action,
          l.resource_type,
          l.resource_id,
          l.description,
          l.ip_address,
        ]
          .map(esc)
          .join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + rows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `yetaf-audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2">
          <IconShield size={18} className="text-brand" />
          <div>
            <h2 className="font-display text-lg font-bold text-foreground">
              Security &amp; Compliance Audit Log
            </h2>
            <p className="text-xs text-muted-foreground">
              Recent authentication events, password changes, user administration, and compliance actions.
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={exportCsv} disabled={logs.length === 0}>
          Export Audit CSV
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <IconSearch size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by actor email or description..."
            className="w-full rounded-lg border border-border bg-card py-2 pl-9 pr-3 text-xs text-foreground"
          />
        </div>
        <select
          value={actionFilter}
          onChange={(e) => {
            setActionFilter(e.target.value);
            void fetchLogs(e.target.value, query);
          }}
          className="rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground"
        >
          {ACTION_OPTIONS.map((a) => (
            <option key={a || "all"} value={a}>
              {a || "All Audit Actions"}
            </option>
          ))}
        </select>
        <Button variant="brand" size="sm" onClick={() => fetchLogs(actionFilter, query)}>
          Search
        </Button>
      </div>

      {loading ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-xs text-muted-foreground">
          Loading audit entries…
        </div>
      ) : logs.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-xs text-muted-foreground">
          No audit log entries match your filter.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-xs">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="border-b border-border bg-muted/60 text-muted-foreground font-semibold">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground whitespace-nowrap" suppressHydrationWarning>
                    {new Date(log.created_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-foreground">{log.actor_email}</div>
                    <div className="text-[10px] uppercase text-muted-foreground">{log.actor_role}</div>
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        log.action.includes("failure") || log.action.includes("rate_limited")
                          ? "bg-rose-500/10 text-rose-700 dark:text-rose-300"
                          : log.action.includes("password")
                          ? "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                          : "bg-muted text-foreground"
                      }`}
                    >
                      {log.action}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-foreground/90 max-w-md">
                    {log.description || "—"}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
                    {log.ip_address || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
