ALTER TABLE reports ADD COLUMN IF NOT EXISTS merged_into_report_id BIGINT REFERENCES reports(id) ON DELETE SET NULL;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS duplicate_reason TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_reports_merged_into ON reports(merged_into_report_id);
