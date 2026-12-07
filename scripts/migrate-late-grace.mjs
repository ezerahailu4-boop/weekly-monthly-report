import { neon } from "@neondatabase/serverless";
import { getDatabaseUrl } from "./db-env.mjs";

const sql = neon(getDatabaseUrl());

async function main() {
  console.log("Migrating Neon database for 48h Late-Submission Grace Window...");

  // 1. Extend disciplinary_warnings with 48h grace window tracking
  await sql`
    ALTER TABLE disciplinary_warnings
    ADD COLUMN IF NOT EXISTS grace_expires_at TIMESTAMPTZ;
  `;
  await sql`
    ALTER TABLE disciplinary_warnings
    ADD COLUMN IF NOT EXISTS grace_consumed_at TIMESTAMPTZ;
  `;
  await sql`
    ALTER TABLE disciplinary_warnings
    ADD COLUMN IF NOT EXISTS grace_report_id UUID REFERENCES reports(id) ON DELETE SET NULL;
  `;

  // Backfill grace_expires_at for any already acknowledged warnings (48h from acknowledged_at)
  await sql`
    UPDATE disciplinary_warnings
    SET grace_expires_at = acknowledged_at + interval '48 hours'
    WHERE status = 'acknowledged'
      AND acknowledged_at IS NOT NULL
      AND grace_expires_at IS NULL;
  `;

  console.log("Extended disciplinary_warnings with grace_expires_at, grace_consumed_at, and grace_report_id.");

  // 2. Extend reports with late submission audit metadata
  await sql`
    ALTER TABLE reports
    ADD COLUMN IF NOT EXISTS is_late BOOLEAN NOT NULL DEFAULT false;
  `;
  await sql`
    ALTER TABLE reports
    ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;
  `;
  await sql`
    ALTER TABLE reports
    ADD COLUMN IF NOT EXISTS late_warning_id UUID REFERENCES disciplinary_warnings(id) ON DELETE SET NULL;
  `;
  await sql`
    ALTER TABLE reports
    ADD COLUMN IF NOT EXISTS late_period_label TEXT;
  `;

  // Backfill submitted_at for existing submitted/reviewed reports
  await sql`
    UPDATE reports
    SET submitted_at = COALESCE(submitted_at, created_at)
    WHERE status IN ('submitted', 'reviewed')
      AND submitted_at IS NULL;
  `;

  console.log("Extended reports with is_late, submitted_at, late_warning_id, and late_period_label.");
  console.log("48h late-submission grace migration completed successfully!");
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
