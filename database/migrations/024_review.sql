BEGIN;
ALTER TABLE cases ADD COLUMN IF NOT EXISTS review_priority text NOT NULL DEFAULT 'normal'
  CHECK (review_priority IN ('normal','high','urgent'));
CREATE TABLE IF NOT EXISTS sign_in_failures_hourly (
  bucket timestamptz PRIMARY KEY,
  failures bigint NOT NULL DEFAULT 0
);
COMMIT;
