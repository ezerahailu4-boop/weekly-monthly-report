import { neon } from "@neondatabase/serverless";
import { getDatabaseUrl } from "./db-env.mjs";

const sql = neon(getDatabaseUrl());

async function main() {
  console.log("Connecting to Neon database...");

  // 1. Allow 'revision_requested' in reports.status CHECK constraint
  await sql`
    DO $$
    DECLARE
      c RECORD;
    BEGIN
      FOR c IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'reports'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%status%'
      LOOP
        EXECUTE format('ALTER TABLE reports DROP CONSTRAINT IF EXISTS %I', c.conname);
      END LOOP;
    END $$;
  `;
  await sql`
    ALTER TABLE reports
      ADD CONSTRAINT reports_status_check
      CHECK (status IN ('draft', 'submitted', 'revision_requested', 'reviewed'));
  `;

  // 2. Threaded comments on reports
  await sql`
    CREATE TABLE IF NOT EXISTS report_comments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      report_id UUID NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
      user_id UUID REFERENCES users(id) ON DELETE SET NULL,
      message TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS report_comments_report_idx
      ON report_comments (report_id, created_at ASC);
  `;

  // 3. Employee leave / excused-absence dates
  await sql`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS excused_from DATE,
      ADD COLUMN IF NOT EXISTS excused_until DATE,
      ADD COLUMN IF NOT EXISTS excused_reason TEXT;
  `;

  // 4. Grace-expiry escalation notification tracking
  await sql`
    ALTER TABLE disciplinary_warnings
      ADD COLUMN IF NOT EXISTS grace_expiry_notified_at TIMESTAMPTZ;
  `;

  // 5. Distributed rate limiting table for serverless endpoints
  await sql`
    CREATE TABLE IF NOT EXISTS rate_limit_entries (
      key TEXT PRIMARY KEY,
      count INTEGER NOT NULL DEFAULT 1,
      reset_at TIMESTAMPTZ NOT NULL
    );
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS rate_limit_entries_reset_idx
      ON rate_limit_entries (reset_at);
  `;

  console.log("Hardening migration completed cleanly.");
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
