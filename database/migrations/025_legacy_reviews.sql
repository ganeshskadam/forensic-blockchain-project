CREATE TABLE IF NOT EXISTS legacy_review_events (
  event_id bigserial PRIMARY KEY,
  evidence_id varchar(50) NOT NULL REFERENCES evidence(evidence_id),
  fingerprint varchar(64) NOT NULL,
  previous_id bigint NOT NULL CHECK (previous_id >= 0),
  action text NOT NULL CHECK (action IN ('acknowledge','reopen')),
  reason text NOT NULL CHECK (char_length(trim(reason)) BETWEEN 10 AND 500),
  actor integer NOT NULL REFERENCES users(user_id),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(evidence_id,previous_id)
);
