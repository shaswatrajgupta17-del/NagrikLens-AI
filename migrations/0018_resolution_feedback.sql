CREATE TABLE IF NOT EXISTS resolution_feedback (
 id BIGSERIAL PRIMARY KEY,
 report_id BIGINT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL,
 decision TEXT NOT NULL CHECK(decision IN ('confirmed','disputed')),
 note TEXT NOT NULL DEFAULT '',
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(report_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_resolution_feedback_report ON resolution_feedback(report_id,created_at DESC);
