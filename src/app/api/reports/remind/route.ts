import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getCompanySettingsForUser } from "@/lib/portalSettings";
import { escapeTelegramHtml, sendTelegramMessage } from "@/lib/telegram";
import { createNotification } from "@/lib/activity";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (user.role !== "admin" && user.role !== "super_admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { userId, reportType, periodLabel } = await request.json();
    if (!userId || !reportType) {
      return NextResponse.json(
        { error: "userId and reportType are required." },
        { status: 400 }
      );
    }

    const rows = await sql`
      SELECT id, full_name, telegram_chat_id, company_id
      FROM users
      WHERE id = ${userId}
      LIMIT 1;
    `;

    if (rows.length === 0) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    const target = rows[0];
    if (user.role !== "super_admin" && target.company_id !== user.company_id) {
      return NextResponse.json(
        { error: "Forbidden: You can only remind users in your company." },
        { status: 403 }
      );
    }

    const typeTitle =
      reportType === "monthly" ? "Monthly Progress Report" : "Weekly Performance Report";
    const submitPath = `/reports/new/${reportType === "monthly" ? "monthly" : "weekly"}`;

    await createNotification({
      userId: String(target.id),
      title: `Reminder: ${typeTitle}`,
      message: periodLabel
        ? `Management requested your ${typeTitle} for ${periodLabel}.`
        : `Management requested your ${typeTitle}.`,
      href: submitPath,
      kind: "warning",
    }).catch(() => {});

    const settings = await getCompanySettingsForUser(String(target.id));
    if (!settings.telegram_bot_token) {
      return NextResponse.json(
        { error: "Telegram bot token is not configured for this company (in-app reminder sent)." },
        { status: 400 }
      );
    }

    if (!target.telegram_chat_id) {
      return NextResponse.json(
        { error: `${target.full_name} has not linked Telegram yet (in-app reminder sent).` },
        { status: 400 }
      );
    }

    const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
    const targetUrl = `${origin.replace(/\/$/, "")}${submitPath}`;

    const text =
      `⏰ <b>Report Submission Reminder — YETAF HOLDING</b>\n\n` +
      `Hello <b>${escapeTelegramHtml(target.full_name)}</b>,\n` +
      `Management noticed your <b>${typeTitle}</b>${
        periodLabel ? ` for <b>${escapeTelegramHtml(periodLabel)}</b>` : ""
      } has not been submitted yet.\n\n` +
      `Please log in to the YETAF HOLDING Portal to complete and submit your report.`;

    const res = await sendTelegramMessage({
      botToken: settings.telegram_bot_token,
      chatId: target.telegram_chat_id,
      text,
      portalHttpsUrl: targetUrl,
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: res.error || "Failed to deliver Telegram reminder." },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to send reminder";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
