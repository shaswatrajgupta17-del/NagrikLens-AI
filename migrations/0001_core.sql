CREATE TABLE wards (
  id BIGSERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'Demo City',
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  population INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE neighbourhoods (
  id BIGSERIAL PRIMARY KEY,
  ward_id BIGINT NOT NULL REFERENCES wards(id),
  name TEXT NOT NULL,
  reporting_access NUMERIC(5,2) NOT NULL DEFAULT 50,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (ward_id, name)
);
CREATE TABLE reports (
  id BIGSERIAL PRIMARY KEY,
  report_code TEXT NOT NULL UNIQUE,
  ward_id BIGINT NOT NULL REFERENCES wards(id),
  neighbourhood_id BIGINT NOT NULL REFERENCES neighbourhoods(id),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL DEFAULT 'received',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE observations (
  id BIGSERIAL PRIMARY KEY,
  ward_id BIGINT NOT NULL REFERENCES wards(id),
  neighbourhood_id BIGINT NOT NULL REFERENCES neighbourhoods(id),
  category TEXT NOT NULL,
  note TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  source_type TEXT NOT NULL,
  reliability NUMERIC(5,2) NOT NULL DEFAULT 0.7,
  severity INTEGER NOT NULL DEFAULT 3,
  observed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE ground_truth_issues (
  id BIGSERIAL PRIMARY KEY,
  ward_id BIGINT NOT NULL REFERENCES wards(id),
  neighbourhood_id BIGINT NOT NULL REFERENCES neighbourhoods(id),
  category TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  issue_key TEXT NOT NULL UNIQUE
);
CREATE TABLE missions (
  id BIGSERIAL PRIMARY KEY,
  candidate_key TEXT NOT NULL,
  title TEXT NOT NULL,
  ward_name TEXT NOT NULL,
  neighbourhood_name TEXT NOT NULL,
  category TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  priority_score INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'assigned',
  assigned_to TEXT NOT NULL DEFAULT 'Field team',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE mission_verifications (
  id BIGSERIAL PRIMARY KEY,
  mission_id BIGINT NOT NULL REFERENCES missions(id),
  outcome TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_reports_neighbourhood ON reports(neighbourhood_id);
CREATE INDEX idx_observations_neighbourhood ON observations(neighbourhood_id);
CREATE INDEX idx_truth_neighbourhood ON ground_truth_issues(neighbourhood_id);
CREATE INDEX idx_missions_status ON missions(status);