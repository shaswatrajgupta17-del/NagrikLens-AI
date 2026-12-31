-- Ensure scheduled or manually-triggered SLA scans are safe to retry.
CREATE UNIQUE INDEX IF NOT EXISTS idx_sla_events_once_per_type
 ON sla_events(report_id,event_type);
CREATE UNIQUE INDEX IF NOT EXISTS idx_escalation_events_once_per_level
 ON escalation_events(report_id,escalation_level);
