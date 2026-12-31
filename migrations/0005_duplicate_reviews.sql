CREATE TABLE IF NOT EXISTS duplicate_group_reviews (
  group_key TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'reviewed',
  note TEXT NOT NULL DEFAULT '',
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
