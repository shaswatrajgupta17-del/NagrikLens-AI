-- Community challenges are separate from individual WardQuest missions.
-- Rewards are claimed once per user/challenge through an idempotent ledger key.
CREATE TABLE IF NOT EXISTS community_challenges (
  id BIGSERIAL PRIMARY KEY,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 120),
  description TEXT NOT NULL DEFAULT '',
  challenge_type TEXT NOT NULL DEFAULT 'verified_missions'
    CHECK (challenge_type = 'verified_missions'),
  ward_id BIGINT REFERENCES wards(id) ON DELETE SET NULL,
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  target_count INTEGER NOT NULL CHECK (target_count BETWEEN 1 AND 500),
  reward_points INTEGER NOT NULL DEFAULT 25 CHECK (reward_points BETWEEN 1 AND 500),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','active','completed','cancelled')),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_at > start_at),
  CHECK (end_at <= start_at + INTERVAL '90 days')
);

CREATE TABLE IF NOT EXISTS community_challenge_participants (
  id BIGSERIAL PRIMARY KEY,
  challenge_id BIGINT NOT NULL REFERENCES community_challenges(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (challenge_id,user_id)
);

ALTER TABLE points_ledger
  ADD COLUMN IF NOT EXISTS challenge_id BIGINT
  REFERENCES community_challenges(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_points_ledger_challenge_once
  ON points_ledger(user_id,challenge_id)
  WHERE challenge_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_community_challenges_public
  ON community_challenges(status,start_at,end_at);

CREATE INDEX IF NOT EXISTS idx_community_challenge_participants_user
  ON community_challenge_participants(user_id,joined_at DESC);
