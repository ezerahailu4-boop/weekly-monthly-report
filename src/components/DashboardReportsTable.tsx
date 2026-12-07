"use client";

import React, { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
  TablePagination,
  TableSortHeader,
  StatusBadge,
  Button,
  EmptyState,
  SkeletonTable,
  Input,
  Select,
} from "@/components/ui";
import {
  IconCalendar,
  IconDownload,
  IconEdit,
  IconEye,
  IconFileText,
  IconMessageSquare,
  IconSearch,
  IconTrash,
  IconBuilding,
} from "@/components/Icons";
import type { ReportRow } from "@/types/report";
import { formatDate } from "@/lib/dateUtils";
import { HoldingDepartmentScorecard } from "@/components/HoldingDepartmentScorecard";

type SortField = "type" | "author" | "company" | "period" | "status" | "date";

export function DashboardReportsTable({
  initialReports,
  showAuthor = false,
  isPrivileged = false,
  windowLocked = false,
  loading = false,
  error = null,
  onRetry,
}: {
  initialReports: ReportRow[];
  showAuthor?: boolean;
  isPrivileged?: boolean;
  windowLocked?: boolean;
  loading?: boolean;
  error?: Error | null;
  onRetry?: () => void;
}) {
  const router = useRouter();
  const [reports, setReports] = useState<ReportRow[]>(initialReports);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [departmentFilter, setDepartmentFilter] = useState<string>("all");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [errorState, setErrorState] = useState<string | null>(null);

  // Keyboard shortcuts: Cmd/Ctrl+K focuses search, ? shows help
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const input = document.querySelector<HTMLInputElement>('[data-testid="reports-search"]');
        input?.focus();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Pagination & Sorting state
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;
  const [sortField, setSortField] = useState<SortField | null>("date");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  // Extract unique departments for filter dropdown
  const departments = useMemo(() => {
    return Array.from(
      new Set(
        reports
          .map((r) => r.author_department || r.profiles?.department)
          .filter(Boolean) as string[]
      )
    );
  }, [reports]);

  // Handle Sort Toggle
  function handleSort(field: SortField) {
    if (sortField === field) {
      setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortOrder("asc");
    }
    setCurrentPage(1);
  }

  // Filtered & Sorted Reports
  const processedReports = useMemo(() => {
    const filtered = reports.filter((r) => {
      const matchesType = typeFilter === "all" || r.report_type === typeFilter;
      const matchesStatus = statusFilter === "all" || r.status === statusFilter;
      const dept = r.author_department || r.profiles?.department || "";
      const matchesDept = departmentFilter === "all" || dept === departmentFilter;
      const author = r.author_name || r.profiles?.full_name || "";
      const matchesSearch =
        !search ||
        r.period_start.includes(search) ||
        r.period_end.includes(search) ||
        r.report_type.toLowerCase().includes(search.toLowerCase()) ||
        author.toLowerCase().includes(search.toLowerCase()) ||
        dept.toLowerCase().includes(search.toLowerCase()) ||
        (r.company_name || "").toLowerCase().includes(search.toLowerCase());

      return matchesType && matchesStatus && matchesDept && matchesSearch;
    });

    if (!sortField) return filtered;

    return [...filtered].sort((a, b) => {
      let comp = 0;
      switch (sortField) {
        case "type":
          comp = a.report_type.localeCompare(b.report_type);
          break;
        case "author": {
          const aAuth = a.author_name || a.profiles?.full_name || "";
          const bAuth = b.author_name || b.profiles?.full_name || "";
          comp = aAuth.localeCompare(bAuth);
          break;
        }
        case "company": {
          const aComp = a.company_name || a.author_department || "";
          const bComp = b.company_name || b.author_department || "";
          comp = aComp.localeCompare(bComp);
          break;
        }
        case "period":
          comp = a.period_start.localeCompare(b.period_start);
          break;
        case "status":
          comp = a.status.localeCompare(b.status);
          break;
        case "date": {
          const aDate = new Date(a.updated_at || a.created_at).getTime();
          const bDate = new Date(b.updated_at || b.created_at).getTime();
          comp = aDate - bDate;
          break;
        }
      }
      return sortOrder === "asc" ? comp : -comp;
    });
  }, [reports, search, typeFilter, statusFilter, departmentFilter, sortField, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(processedReports.length / pageSize));
  const paginatedReports = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return processedReports.slice(start, start + pageSize);
  }, [processedReports, currentPage, pageSize]);

  async function handleDelete(id: string) {
    setDeleteConfirmId(id);
  }

  async function confirmDelete(id: string) {
    setDeleteConfirmId(null);
    setDeletingId(id);
    try {
      const res = await fetch(`/api/reports/${id}`, { method: "DELETE" });
      const json = await res.json();
      if (res.ok && json.success) {
        setReports((prev) => prev.filter((r) => r.id !== id));
        router.refresh();
      } else {
        setErrorState("Failed to delete report: " + (json.error || "Unknown error"));
      }
    } catch (err: unknown) {
      setErrorState("Failed to delete report: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setDeletingId(null);
    }
  }

  function cancelDelete() {
    setDeleteConfirmId(null);
  }

  return (
    <div className="space-y-4">
      {/* Subsidiary Performance Scorecard */}
      {showAuthor && (
        <HoldingDepartmentScorecard
          reports={reports}
          selectedDepartment={departmentFilter}
          onSelectDepartment={(dept) => {
            setDepartmentFilter(dept);
            setCurrentPage(1);
          }}
        />
      )}

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-md w-full">
          <Input
            type="text"
            placeholder="Filter by keyword, period, or author..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
            leftIcon={<IconSearch size={14} />}
            rightIcon={
              search ? (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="text-muted-foreground hover:text-foreground text-xs cursor-pointer"
                >
                  &times;
                </button>
              ) : undefined
            }
            data-testid="reports-search"
          />
        </div>

        {errorState && (
          <div className="flex items-center gap-2 rounded-lg bg-destructive-50 border border-destructive-100 px-3 py-2 text-xs text-destructive-700">
            <span className="flex shrink-0 rounded-full bg-destructive-100 text-destructive p-1">
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </span>
            <span className="leading-none">{errorState}</span>
            <button
              type="button"
              onClick={() => setErrorState(null)}
              className="ml-2 text-destructive hover:text-destructive/80"
              aria-label="Dismiss error"
            >
              ✕
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Department Filter (for Direction / Admin) */}
          {showAuthor && departments.length > 0 && (
            <div className="w-48">
              <Select
                value={departmentFilter}
                onChange={(e) => {
                  setDepartmentFilter(e.target.value);
                  setCurrentPage(1);
                }}
              >
                <option value="all">All Departments</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
            </div>
          )}

          {/* Type Segmented Control */}
          <div className="inline-flex h-9 items-center rounded-lg bg-muted/60 p-1 text-muted-foreground border border-border">
            {(["all", "weekly", "monthly"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTypeFilter(t);
                  setCurrentPage(1);
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-all duration-150 cursor-pointer ${
                  typeFilter === t
                    ? "bg-card text-foreground shadow-2xs font-semibold"
                    : "hover:text-foreground"
                }`}
              >
                {t === "all" ? "All Types" : t.charAt(0).toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>

          {/* Status Segmented Control */}
          <div className="inline-flex h-9 items-center rounded-lg bg-muted/60 p-1 text-muted-foreground border border-border">
            {(["all", "submitted", "reviewed", "draft"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setStatusFilter(s);
                  setCurrentPage(1);
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-all duration-150 cursor-pointer ${
                  statusFilter === s
                    ? "bg-card text-foreground shadow-2xs font-semibold"
                    : "hover:text-foreground"
                }`}
              >
                {s === "all"
                  ? "All"
                  : s === "draft"
                  ? "Drafts"
                  : s.charAt(0).toUpperCase() + s.slice(1)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Reports Table: loading / error / empty / data states */}
      {loading && (
        <SkeletonTable rows={6} cols={6} className="mt-4" />
      )}

      {!loading && error && (
        <div className="mt-8 flex flex-col items-center justify-center p-8 text-center rounded-lg border border-dashed border-border bg-card/60">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-destructive-50 text-destructive-600 ring-1 ring-destructive-100 mb-4">
            <svg
              className="h-6 w-6"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.5}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
          <h3 className="text-base font-semibold text-foreground">Something went wrong</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {error instanceof Error ? error.message : "Failed to load reports."}
          </p>
          {onRetry && (
            <Button
              key="retry"
              variant="brand"
              size="sm"
              onClick={onRetry}
              className="mt-4"
            >
              Try again
            </Button>
          )}
        </div>
      )}

      {!loading && !error && processedReports.length === 0 ? (
        <EmptyState
          title="No report records found"
          description={
            search || typeFilter !== "all" || statusFilter !== "all"
              ? "Try adjusting search terms or clearing active filters."
              : "Create a new weekly or monthly performance report to get started."
          }
          actionLabel="New Weekly Report"
          onAction={() => router.push("/reports/new/weekly")}
          secondaryActionLabel="New Monthly Report"
          onSecondaryAction={() => router.push("/reports/new/monthly")}
        />
      ) : (
        !loading && !error && (
          <div className="space-y-0">
          <Table>
            <TableHeader>
              <tr>
                <TableHead>
                  <TableSortHeader
                    columnKey="type"
                    label="Report Details"
                    currentSort={sortField}
                    currentOrder={sortOrder}
                    onSort={handleSort}
                  />
                </TableHead>
                {showAuthor && (
                  <TableHead>
                    <TableSortHeader
                      columnKey="author"
                      label="Author & Dept"
                      currentSort={sortField}
                      currentOrder={sortOrder}
                      onSort={handleSort}
                    />
                  </TableHead>
                )}
                {showAuthor && isPrivileged && (
                  <TableHead>
                    <TableSortHeader
                      columnKey="company"
                      label="Company"
                      currentSort={sortField}
                      currentOrder={sortOrder}
                      onSort={handleSort}
                    />
                  </TableHead>
                )}
                <TableHead>
                  <TableSortHeader
                    columnKey="period"
                    label="Period Window"
                    currentSort={sortField}
                    currentOrder={sortOrder}
                    onSort={handleSort}
                  />
                </TableHead>
                <TableHead>
                  <TableSortHeader
                    columnKey="status"
                    label="Review Status"
                    currentSort={sortField}
                    currentOrder={sortOrder}
                    onSort={handleSort}
                  />
                </TableHead>
                <TableHead>
                  <TableSortHeader
                    columnKey="date"
                    label="Last Updated"
                    currentSort={sortField}
                    currentOrder={sortOrder}
                    onSort={handleSort}
                  />
                </TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </tr>
            </TableHeader>
            <TableBody>
              {paginatedReports.map((r) => {
                const author = r.author_name || r.profiles?.full_name || "Staff Member";
                const dept = r.author_department || r.profiles?.department || "Operations";
                const hasNotes = !!r.review_notes;

                return (
                  <TableRow key={r.id}>
                    {/* Report Type & Ref */}
                    <TableCell className="font-semibold text-foreground">
                      <div className="flex items-center gap-3">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg shadow-2xs border ${
                            r.report_type === "weekly"
                              ? "bg-brand-50 text-brand border-brand-100"
                              : "bg-warning-50 text-warning-700 border-warning-100"
                          }`}
                        >
                          <IconFileText size={15} />
                        </span>
                        <div>
                          <Link
                            href={`/reports/${r.id}`}
                            className="capitalize hover:text-accent font-semibold text-foreground transition-colors"
                          >
                            {r.report_type} Performance Report
                          </Link>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span className="font-mono text-[10px] text-muted-foreground">
                              YH-{r.id.slice(0, 8).toUpperCase()}
                            </span>
                            {r.is_late && (
                              <span
                                title={
                                  r.submitted_at
                                    ? `Missed deadline (${r.late_period_label || "overdue"}) · Submitted ${formatDate(r.submitted_at)}`
                                    : "Missed deadline · Submitted late"
                                }
                                className="inline-flex items-center gap-1 rounded border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300"
                              >
                                Late · Missed Deadline
                              </span>
                            )}
                            {hasNotes && (
                              <span className="inline-flex items-center gap-1 rounded border border-brand-100 px-1.5 py-0.5 text-[10px] font-medium text-brand-700 bg-brand-50">
                                <IconMessageSquare size={10} />
                                Guidance Attached
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </TableCell>

                    {/* Author & Dept */}
                    {showAuthor && (
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted border border-border text-[10px] font-bold text-foreground">
                            {author
                              .split(" ")
                              .map((n) => n[0])
                              .slice(0, 2)
                              .join("")}
                          </div>
                          <div>
                            <p className="font-medium text-foreground leading-tight text-xs">
                              {author}
                            </p>
                            <p className="text-[10px] text-muted-foreground">{dept}</p>
                          </div>
                        </div>
                      </TableCell>
                    )}

                    {/* Company */}
                    {showAuthor && isPrivileged && (
                      <TableCell>
                        <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/60 px-2 py-1 text-xs text-foreground">
                          <IconBuilding size={11} className="text-muted-foreground" />
                          <span>{r.company_name || "YETAF HOLDING"}</span>
                        </div>
                      </TableCell>
                    )}

                    {/* Period Window */}
                    <TableCell className="text-foreground font-medium">
                      <div className="inline-flex items-center gap-1.5 rounded-md bg-muted/60 px-2.5 py-1 border border-border/80 text-xs">
                        <IconCalendar size={12} className="text-muted-foreground" />
                        <span>
                          {r.period_start} &rarr; {r.period_end}
                        </span>
                      </div>
                    </TableCell>

                    {/* Status Badge */}
                    <TableCell>
                      <StatusBadge status={r.status} size="sm" />
                    </TableCell>

                    {/* Last Updated */}
                    <TableCell className="text-muted-foreground text-xs" suppressHydrationWarning>
                      <div>{formatDate(r.submitted_at || r.updated_at || r.created_at)}</div>
                      {r.is_late && (
                        <div className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                          Missed deadline{r.late_period_label ? ` (${r.late_period_label})` : ""}
                        </div>
                      )}
                    </TableCell>

                    {/* Actions */}
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Link href={`/reports/${r.id}`}>
                          <Button variant="ghost" size="xs" leftIcon={<IconEye size={12} />}>
                            View
                          </Button>
                        </Link>

                        {r.status === "draft" && !windowLocked && (
                          <Link href={`/reports/${r.id}/edit`}>
                            <Button variant="outline" size="xs" leftIcon={<IconEdit size={12} />}>
                              Edit
                            </Button>
                          </Link>
                        )}

                        <a href={`/api/reports/${r.id}/export/docx`} download>
                          <Button variant="outline" size="xs" leftIcon={<IconDownload size={12} />}>
                            Word
                          </Button>
                        </a>

                        {r.status === "draft" && (
                          <>
                            <Button
                              variant="destructive"
                              size="xs"
                              loading={deletingId === r.id}
                              onClick={() => handleDelete(r.id)}
                              leftIcon={<IconTrash size={12} />}
                              disabled={deleteConfirmId !== null && deleteConfirmId !== r.id}
                            >
                              Delete
                            </Button>
                            {deleteConfirmId === r.id && (
                              <div
                                className="absolute top-full left-0 mt-1 z-50 w-48 rounded-lg border border-border bg-card shadow-lg p-3 animate-in fade-in-zoom-in duration-100"
                                role="dialog"
                                aria-modal="true"
                                aria-label="Confirm delete"
                              >
                                <p className="text-xs font-medium text-foreground mb-2">
                                  Delete this report? This cannot be undone.
                                </p>
                                <div className="flex gap-2">
                                  <Button
                                    variant="destructive"
                                    size="xs"
                                    onClick={() => confirmDelete(r.id)}
                                    className="flex-1"
                                  >
                                    Delete
                                  </Button>
                                  <Button
                                    variant="outline"
                                    size="xs"
                                    onClick={cancelDelete}
                                    className="flex-1"
                                  >
                                    Cancel
                                  </Button>
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          {/* Pagination Controls */}
          <TablePagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={processedReports.length}
            onPageChange={(page) => setCurrentPage(page)}
          />
        </div>
      ))}
    </div>
  );
}
