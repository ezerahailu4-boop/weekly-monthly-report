import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isSuperAdmin = user.role === "super_admin";
  const isAdmin = user.role === "admin";

  interface CsvReportRow {
    id: string;
    report_type: string;
    period_start: string;
    period_end: string;
    status: string;
    is_late: boolean;
    submitted_at: string | Date | null;
    late_period_label: string | null;
    created_at: string | Date;
    updated_at: string | Date;
    review_notes: string | null;
    reviewed_at: string | Date | null;
    company_name: string | null;
    author_name: string | null;
    author_department: string | null;
    author_email: string | null;
    reviewer_name: string | null;
  }

  const rows = (
    isSuperAdmin
      ? await sql`
          SELECT r.id, r.report_type,
                 to_char(r.period_start, 'YYYY-MM-DD') as period_start,
                 to_char(r.period_end, 'YYYY-MM-DD') as period_end,
                 r.status, r.is_late, r.submitted_at, r.late_period_label,
                 r.created_at, r.updated_at,
                 r.review_notes, r.reviewed_at,
                 c.name as company_name,
                 u.full_name as author_name, u.department as author_department, u.email as author_email,
                 rev.full_name as reviewer_name
          FROM reports r
          LEFT JOIN companies c ON r.company_id = c.id
          LEFT JOIN users u ON r.user_id = u.id
          LEFT JOIN users rev ON r.reviewed_by = rev.id
          ORDER BY r.created_at DESC;
        `
      : isAdmin
        ? await sql`
          SELECT r.id, r.report_type,
                 to_char(r.period_start, 'YYYY-MM-DD') as period_start,
                 to_char(r.period_end, 'YYYY-MM-DD') as period_end,
                 r.status, r.is_late, r.submitted_at, r.late_period_label,
                 r.created_at, r.updated_at,
                 r.review_notes, r.reviewed_at,
                 c.name as company_name,
                 u.full_name as author_name, u.department as author_department, u.email as author_email,
                 rev.full_name as reviewer_name
          FROM reports r
          LEFT JOIN companies c ON r.company_id = c.id
          LEFT JOIN users u ON r.user_id = u.id
          LEFT JOIN users rev ON r.reviewed_by = rev.id
          WHERE r.company_id = ${user.company_id}
          ORDER BY r.created_at DESC;
        `
        : await sql`
          SELECT r.id, r.report_type,
                 to_char(r.period_start, 'YYYY-MM-DD') as period_start,
                 to_char(r.period_end, 'YYYY-MM-DD') as period_end,
                 r.status, r.is_late, r.submitted_at, r.late_period_label,
                 r.created_at, r.updated_at,
                 r.review_notes, r.reviewed_at,
                 c.name as company_name,
                 u.full_name as author_name, u.department as author_department, u.email as author_email,
                 rev.full_name as reviewer_name
          FROM reports r
          LEFT JOIN companies c ON r.company_id = c.id
          LEFT JOIN users u ON r.user_id = u.id
          LEFT JOIN users rev ON r.reviewed_by = rev.id
          WHERE r.user_id = ${user.id}
          ORDER BY r.created_at DESC;
        `
  ) as CsvReportRow[];

  const headers = [
    "Report ID",
    "Company",
    "Report Type",
    "Period Start",
    "Period End",
    "Author Name",
    "Department",
    "Author Email",
    "Review Status",
    "Late Submission",
    "Submitted At (UTC)",
    "Missed Period Label",
    "Reviewing Executive",
    "Review Date",
    "Review Directives / Notes",
    "Created Timestamp",
    "Last Updated",
  ];

  function escapeCsvCell(cell: unknown) {
    if (cell === null || cell === undefined) return '""';
    const str = String(cell).replace(/"/g, '""');
    return `"${str}"`;
  }

  const csvRows = [
    headers.join(","),
    ...rows.map((r) =>
      [
        `YH-${r.id.slice(0, 8).toUpperCase()}`,
        r.company_name || "",
        r.report_type,
        r.period_start,
        r.period_end,
        r.author_name || "",
        r.author_department || "",
        r.author_email || "",
        r.status,
        r.is_late ? "YES (Missed Deadline)" : "No",
        r.submitted_at ? new Date(r.submitted_at).toISOString().slice(0, 19) : "",
        r.late_period_label || "",
        r.reviewer_name || "",
        r.reviewed_at ? String(r.reviewed_at).slice(0, 10) : "",
        r.review_notes || "",
        String(r.created_at).slice(0, 19),
        String(r.updated_at).slice(0, 19),
      ]
        .map(escapeCsvCell)
        .join(",")
    ),
  ];

  const csvContent = "\uFEFF" + csvRows.join("\r\n");

  return new NextResponse(csvContent, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="yetaf-holding-reports-summary-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
