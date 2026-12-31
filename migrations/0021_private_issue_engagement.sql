-- Keep resident engagement identities private while preserving public issue totals.
ALTER TABLE reports ADD COLUMN IF NOT EXISTS support_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS follower_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS rereport_count INTEGER NOT NULL DEFAULT 0;

UPDATE reports r SET
  support_count=(SELECT count(*)::int FROM issue_supports s WHERE s.report_id=r.id),
  follower_count=(SELECT count(*)::int FROM issue_subscriptions f WHERE f.report_id=r.id),
  rereport_count=(SELECT count(*)::int FROM issue_rereports x WHERE x.report_id=r.id);

CREATE OR REPLACE FUNCTION maintain_issue_engagement_counts() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE target_report_id BIGINT;
BEGIN
  target_report_id := CASE WHEN TG_OP='DELETE' THEN OLD.report_id ELSE NEW.report_id END;
  IF TG_TABLE_NAME='issue_supports' THEN
    UPDATE public.reports SET support_count=(SELECT count(*)::int FROM public.issue_supports WHERE report_id=target_report_id) WHERE id=target_report_id;
  ELSIF TG_TABLE_NAME='issue_subscriptions' THEN
    UPDATE public.reports SET follower_count=(SELECT count(*)::int FROM public.issue_subscriptions WHERE report_id=target_report_id) WHERE id=target_report_id;
  ELSIF TG_TABLE_NAME='issue_rereports' THEN
    UPDATE public.reports SET rereport_count=(SELECT count(*)::int FROM public.issue_rereports WHERE report_id=target_report_id) WHERE id=target_report_id;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_issue_support_counts ON issue_supports;
CREATE TRIGGER trg_issue_support_counts AFTER INSERT OR DELETE ON issue_supports FOR EACH ROW EXECUTE FUNCTION maintain_issue_engagement_counts();
DROP TRIGGER IF EXISTS trg_issue_subscription_counts ON issue_subscriptions;
CREATE TRIGGER trg_issue_subscription_counts AFTER INSERT OR DELETE ON issue_subscriptions FOR EACH ROW EXECUTE FUNCTION maintain_issue_engagement_counts();
DROP TRIGGER IF EXISTS trg_issue_rereport_counts ON issue_rereports;
CREATE TRIGGER trg_issue_rereport_counts AFTER INSERT OR DELETE ON issue_rereports FOR EACH ROW EXECUTE FUNCTION maintain_issue_engagement_counts();
