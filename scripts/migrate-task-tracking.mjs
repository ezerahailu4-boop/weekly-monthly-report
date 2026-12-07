import { neon } from "@neondatabase/serverless";
import { getDatabaseUrl } from "./db-env.mjs";

const sql = neon(getDatabaseUrl());

async function main() {
  console.log("Migrating Neon database for Task Progress, Blocked Status & Comments...");

  // 1. Add progress and blocked_reason columns to tasks
  await sql`
    ALTER TABLE tasks
    ADD COLUMN IF NOT EXISTS progress INTEGER NOT NULL DEFAULT 0;
  `;
  await sql`
    ALTER TABLE tasks
    ADD COLUMN IF NOT EXISTS blocked_reason TEXT;
  `;

  // Ensure progress check constraint exists
  await sql`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'tasks'::regclass AND conname = 'tasks_progress_check'
      ) THEN
        ALTER TABLE tasks
          ADD CONSTRAINT tasks_progress_check CHECK (progress BETWEEN 0 AND 100);
      END IF;
    END $$;
  `;

  // Replace status check constraint to permit 'blocked' alongside pending/in_progress/completed
  await sql`
    DO $$
    DECLARE
      c_name text;
    BEGIN
      SELECT conname INTO c_name
      FROM pg_constraint
      WHERE conrelid = 'tasks'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) LIKE '%in_progress%'
      LIMIT 1;

      IF c_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE tasks DROP CONSTRAINT %I', c_name);
      END IF;

      ALTER TABLE tasks
        ADD CONSTRAINT tasks_status_check
        CHECK (status IN ('pending', 'in_progress', 'blocked', 'completed'));
    END $$;
  `;

  // Backfill completed tasks to 100% progress
  await sql`
    UPDATE tasks
    SET progress = 100
    WHERE status = 'completed' AND progress < 100;
  `;

  console.log("Updated tasks table with progress (0-100), blocked_reason, and blocked status.");

  // 2. Create task_comments table for progress updates, status logs, and discussion
  await sql`
    CREATE TABLE IF NOT EXISTS task_comments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message TEXT NOT NULL,
      attachment JSONB,
      progress_snapshot INTEGER CHECK (progress_snapshot BETWEEN 0 AND 100),
      status_snapshot TEXT,
      kind TEXT NOT NULL DEFAULT 'comment' CHECK (kind IN ('comment', 'progress_update', 'status_change')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS task_comments_task_idx
    ON task_comments (task_id, created_at ASC);
  `;

  console.log("Ensured task_comments table and indexes.");
  console.log("Task tracking migration completed successfully!");
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
