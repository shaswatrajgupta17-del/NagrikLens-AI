-- Manual call-centre intake. Caller contact is stored separately and only with explicit consent.
CREATE TABLE IF NOT EXISTS call_center_intakes (
 id BIGSERIAL PRIMARY KEY,
 report_id BIGINT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
 operator_user_id TEXT NOT NULL,
 caller_name TEXT,
 caller_phone TEXT,
 consent_to_contact BOOLEAN NOT NULL DEFAULT FALSE,
 call_timestamp TIMESTAMPTZ NOT NULL DEFAULT now(),
 operator_note TEXT NOT NULL DEFAULT '',
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_call_center_intakes_report ON call_center_intakes(report_id,created_at DESC);
ALTER TABLE reports ADD COLUMN IF NOT EXISTS severity INTEGER NOT NULL DEFAULT 3 CHECK(severity BETWEEN 1 AND 5);
