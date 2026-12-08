import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { createNotification, recordActivity } from "@/lib/activity";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const reportRows = await sql`
    SELECT id, user_id, company_id FROM reports WHERE id = ${id} LIMIT 1;
  `;
  if (reportRows.length === 0) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }
  const rep = reportRows[0];
  const isPrivileged =
    user.role === "super_admin" ||
    (user.role === "admin" && rep.company_id === user.company_id);
  if (rep.user_id !== user.id && !isPrivileged) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const comments = await sql`
    SELECT c.id, c.report_id, c.user_id, c.message, c.created_at,
           u.full_name AS author_name, u.role AS author_role, u.department AS author_department
    FROM report_comments c
    LEFT JOIN users u ON c.user_id = u.id
    WHERE c.report_id = ${id}
    ORDER BY c.created_at ASC;
  `;

  return NextResponse.json({ success: true, comments });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const reportRows = await sql`
    SELECT id, user_id, company_id, report_type FROM reports WHERE id = ${id} LIMIT 1;
  `;
  if (reportRows.length === 0) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }
  const rep = reportRows[0];
  const isPrivileged =
    user.role === "super_admin" ||
    (user.role === "admin" && rep.company_id === user.company_id);
  if (rep.user_id !== user.id && !isPrivileged) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) {
    return NextResponse.json({ error: "Comment message is required." }, { status: 400 });
  }

  const inserted = await sql`
    INSERT INTO report_comments (report_id, user_id, message)
    VALUES (${id}, ${user.id}, ${message})
    RETURNING id, report_id, user_id, message, created_at;
  `;

  await recordActivity({
    actorId: user.id,
    action: "commented on report",
    entityType: "report",
    entityId: id,
  }).catch(() => {});

  if (String(rep.user_id) !== user.id) {
    await createNotification({
      userId: String(rep.user_id),
      title: "New Comment on Your Report",
      message: `${user.full_name || user.email}: ${message.slice(0, 120)}`,
      href: `/reports/${id}`,
      kind: "info",
    }).catch(() => {});
  } else {
    const admins = rep.company_id
      ? await sql`
          SELECT id FROM users
          WHERE id <> ${user.id}
            AND (role = 'super_admin' OR (role = 'admin' AND company_id = ${rep.company_id}));
        `
      : await sql`
          SELECT id FROM users WHERE id <> ${user.id} AND role IN ('admin', 'super_admin');
        `;
    await Promise.allSettled(
      admins.map((adm) =>
        createNotification({
          userId: String(adm.id),
          title: "Author Replied on Report",
          message: `${user.full_name || user.email}: ${message.slice(0, 120)}`,
          href: `/reports/${id}`,
          kind: "info",
        })
      )
    );
  }

  return NextResponse.json({
    success: true,
    comment: {
      ...inserted[0],
      author_name: user.full_name || user.email,
      author_role: user.role,
      author_department: user.department,
    },
  });
}
