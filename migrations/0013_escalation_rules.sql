CREATE TABLE IF NOT EXISTS escalation_rules (
 id BIGSERIAL PRIMARY KEY,
 name TEXT NOT NULL,
 category TEXT,
 priority TEXT,
 after_minutes INTEGER NOT NULL CHECK(after_minutes>0),
 escalation_level INTEGER NOT NULL CHECK(escalation_level BETWEEN 1 AND 10),
 target_role TEXT NOT NULL DEFAULT 'supervisor',
 notify_resident BOOLEAN NOT NULL DEFAULT TRUE,
 enabled BOOLEAN NOT NULL DEFAULT FALSE,
 created_by TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(name,escalation_level)
);
CREATE INDEX IF NOT EXISTS idx_escalation_rules_match ON escalation_rules(enabled,category,priority,after_minutes);
CREATE INDEX IF NOT EXISTS idx_escalation_events_report_level ON escalation_events(report_id,escalation_level);
