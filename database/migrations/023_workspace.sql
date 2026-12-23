BEGIN;
ALTER TABLE users ADD COLUMN IF NOT EXISTS disabled_at timestamptz,
                  ADD COLUMN IF NOT EXISTS session_version integer NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS workspace_events (
  event_id bigserial PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_id integer NOT NULL REFERENCES users(user_id),
  action text NOT NULL,
  target_id integer REFERENCES users(user_id),
  case_id integer REFERENCES cases(case_id),
  details jsonb NOT NULL DEFAULT '{}'
);
COMMIT;
