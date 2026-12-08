import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "admin" && user.role !== "super_admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const actionFilter = searchParams.get("action")?.trim() || null;
  const search = searchParams.get("q")?.trim().toLowerCase() || null;
  const limit = Math.min(parseInt(searchParams.get("limit") || "100", 10), 250);

  const isSuperAdmin = user.role === "super_admin";
  if (!isSuperAdmin && !user.company_id) {
    return NextResponse.json({ error: "Company assignment missing." }, { status: 400 });
  }

  const logs = isSuperAdmin
    ? await sql`
        SELECT a.id, a.actor_id, a.actor_email, a.actor_role, a.action,
               a.resource_type, a.resource_id, a.description, a.ip_address, a.created_at
        FROM audit_logs a
        WHERE (${actionFilter}::text IS NULL OR a.action = ${actionFilter})
          AND (${search}::text IS NULL OR lower(a.actor_email) LIKE '%' || ${search} || '%' OR lower(COALESCE(a.description, '')) LIKE '%' || ${search} || '%')
        ORDER BY a.created_at DESC
        LIMIT ${limit};
      `
    : await sql`
        SELECT a.id, a.actor_id, a.actor_email, a.actor_role, a.action,
               a.resource_type, a.resource_id, a.description, a.ip_address, a.created_at
        FROM audit_logs a
        LEFT JOIN users u ON a.actor_id = u.id
        WHERE (u.company_id = ${user.company_id}::uuid)
          AND (${actionFilter}::text IS NULL OR a.action = ${actionFilter})
          AND (${search}::text IS NULL OR lower(a.actor_email) LIKE '%' || ${search} || '%' OR lower(COALESCE(a.description, '')) LIKE '%' || ${search} || '%')
        ORDER BY a.created_at DESC
        LIMIT ${limit};
      `;

  return NextResponse.json({ success: true, logs });
}
