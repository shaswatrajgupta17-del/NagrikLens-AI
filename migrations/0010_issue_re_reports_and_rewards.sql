-- Civic platform follow-up: re-reports, priority, moderation and idempotent rewards.
ALTER TABLE reports ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'medium';
ALTER TABLE reports ADD COLUMN IF NOT EXISTS priority_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE reports ADD COLUMN IF NOT EXISTS address_verified BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE IF NOT EXISTS issue_rereports (
  id BIGSERIAL PRIMARY KEY,
  report_id BIGINT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(report_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_issue_rereports_report ON issue_rereports(report_id,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_mission_submission_once
  ON mission_submissions(mission_id,user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_points_ledger_mission_once
  ON points_ledger(user_id,mission_id,reason)
  WHERE mission_id IS NOT NULL;
ALTER TABLE public_comments ALTER COLUMN moderation_status SET DEFAULT 'pending';
CREATE INDEX IF NOT EXISTS idx_public_comments_moderation ON public_comments(moderation_status,created_at DESC);
